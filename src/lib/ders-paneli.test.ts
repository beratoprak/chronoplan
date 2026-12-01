import { describe, expect, it } from "vitest";
import { dersOzetleri, durumTablosu, konuBitti, planTarihleri, soruSayisi, sureYazi } from "./ders-paneli";
import type { PlanSatiri } from "./haftalik-plan-kayit";
import type { StudyUnit, UnitProgress } from "./study-plan";

const konu = (id: string, ders_kodu: string, konu_no: number, dilim: "vize" | "final", soru_degeri = 4): StudyUnit =>
  ({ id, ders_kodu, baslik: `${konu_no}-${id}`, tip: "konu", dilim, katman: "cekirdek", tahmini_dakika: 60, soru_degeri, konu_no });
const kayit = (unit_id: string, adimlar: UnitProgress["adimlar"]): UnitProgress =>
  ({ unit_id, durum: "calisildi", gercek_dakika: 0, adimlar });
const satir = (ders_kodu: string, unitIds: string[]): PlanSatiri => ({
  id: `${ders_kodu}-${unitIds[0]}`, user_id: "u", hafta: "2026-W40", tarih: "2026-10-03", gun_turu: "calisma", sira: 1,
  ders_kodu, tur: "konu", dakika: 30, olusturma: "",
  parcalar: unitIds.map((unit_id) => ({ unit_id, baslik: unit_id, dakika: 30, devam: false, bitiyor: true })),
});

describe("konu bitti mi", () => {
  it("çalışma adımlarının hepsi ya da Hakimim", () => {
    const mevcut = ["oku", "izle", "hakim"] as const;
    expect(konuBitti(kayit("a", { oku: "x" }), [...mevcut])).toBe(true);
    expect(konuBitti({ unit_id: "a", durum: "dokunulmadi", gercek_dakika: 0, adimlar: {} }, [...mevcut])).toBe(false);
    expect(konuBitti(kayit("a", { oku: "x", izle: "x" }), [...mevcut])).toBe(true);
    expect(konuBitti(kayit("a", { hakim: "x" }), [...mevcut])).toBe(true);
    expect(konuBitti(undefined)).toBe(false);
  });
});

describe("ders özetleri", () => {
  // İki ders, her biri vizede 5 konu × 4 soru = 20 soru.
  const units = [
    ...[1, 2, 3, 4, 5].map((n) => konu(`m${n}`, "MAT", n, "vize")),
    konu("m6", "MAT", 6, "final"),
    ...[1, 2, 3, 4, 5].map((n) => konu(`t${n}`, "TD", n, "vize")),
  ];
  const ilerleme = new Map<string, UnitProgress>([
    ["t1", kayit("t1", { hakim: "x" })], ["t2", kayit("t2", { hakim: "x" })], ["t3", kayit("t3", { hakim: "x" })],
    ["m1", kayit("m1", { oku: "x", izle: "x", soru: "x" })],
  ]);
  const adimHaritasi = new Map(units.map((u) => [u.id, ["oku", "izle", "soru", "hakim"] as ("oku" | "izle" | "soru" | "hakim")[]]));
  const ozet = dersOzetleri({
    kodlar: ["TD", "MAT"], units, ilerleme, adimHaritasi,
    haftaSatirlari: [satir("MAT", ["m1"]), satir("MAT", ["m2"]), satir("TD", ["t4"])],
    vizeNotlari: new Map([["MAT", 55], ["TD", 45]]),
  });

  it("en az bitmiş ders üstte (v5: eşik yok)", () => {
    expect(ozet.map((o) => o.kod)).toEqual(["MAT", "TD"]);
  });

  it("ilerleme konu sayısıyla; hedef nottan (gereken + 1)", () => {
    const td = ozet.find((o) => o.kod === "TD")!;
    expect(td).toMatchObject({ toplam_konu: 5, biten_konu: 3, kalan_konu: 2, yuzde: 60, gereken: 14, hedef: 15 });
    expect(td).not.toHaveProperty("esikte");
  });

  it("not yoksa gereken yok, hedef varsayılan", () => {
    const [x] = dersOzetleri({ kodlar: ["TD"], units, ilerleme, adimHaritasi, haftaSatirlari: [] });
    expect(x.gereken).toBeNull();
    expect(x.hedef).toBe(13);
  });

  it("vize ve final konuları ayrı, kitap sırasıyla", () => {
    const mat = ozet.find((o) => o.kod === "MAT")!;
    expect(mat.konular.vize.map((u) => u.id)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
    expect(mat.konular.final.map((u) => u.id)).toEqual(["m6"]);
    // m1 okundu: konu öğrenilmiş sayılır (11 Kasım).
    expect(mat.biten_konu).toBe(1);
  });

  it("bu hafta planlanan konular ve biteni", () => {
    const mat = ozet.find((o) => o.kod === "MAT")!;
    expect(mat.buHafta).toEqual(["m1", "m2"]);
    expect(mat.buHaftaBiten).toBe(1);
  });
});

describe("yazı biçimleri", () => {
  it("soru ve süre", () => {
    expect(soruSayisi(3.333)).toBe("3,3 soru");
    expect(soruSayisi(4)).toBe("4 soru");
    expect(sureYazi(45)).toBe("45 dk");
    expect(sureYazi(354)).toBe("5,9 sa");
  });
});

describe("durum tablosu (11 Kasım)", () => {
  const units = [
    ...[1, 2, 3, 4, 5].map((n) => konu(`m${n}`, "MAT", n, "vize")),
    konu("m6", "MAT", 6, "final"),
  ];
  const ilerleme = new Map<string, UnitProgress>([
    ["m1", kayit("m1", { hakim: "x" })],
    ["m4", kayit("m4", { soru: "x" })],
  ]);
  const adimHaritasi = new Map(units.map((u) => [u.id, ["oku", "izle", "soru", "hakim"] as ("oku" | "izle" | "soru" | "hakim")[]]));
  const satirlar = [{ ...satir("MAT", ["m2"]), tarih: "2026-11-12" }, { ...satir("MAT", ["m3"]), tarih: "2026-11-10" }];
  const [d] = durumTablosu({ kodlar: ["MAT"], units, ilerleme, adimHaritasi, planTarihleri: planTarihleri(satirlar, "2026-11-11"), dilim: "vize" });

  it("her konu tek halde; geçmiş günün planı sayılmaz; final konusu yok", () => {
    expect(d.konular.map((k) => [k.id, k.hal])).toEqual([
      ["m1", "bitti"], ["m2", "planda"], ["m4", "basladin"], ["m3", "dokunulmadi"], ["m5", "dokunulmadi"],
    ]);
    expect(d.sayac).toEqual({ bitti: 1, planda: 1, basladin: 1, dokunulmadi: 2 });
    expect(d.konular.find((k) => k.id === "m2")?.planTarihi).toBe("2026-11-12");
  });

  it("konu sayısı ve nottan hedef; soru değeri ve eşik yok (v5)", () => {
    expect(d.toplam_konu).toBe(5);
    const notlu = durumTablosu({ kodlar: ["MAT"], units, ilerleme, adimHaritasi, planTarihleri: new Map(), dilim: "vize", vizeNotlari: new Map([["MAT", 55]]) })[0];
    expect(notlu).toMatchObject({ gereken: 13, hedef: 14 });
    expect(notlu.konular[0]).not.toHaveProperty("soru");
  });
});
