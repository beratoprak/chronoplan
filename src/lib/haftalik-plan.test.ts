import { describe, expect, it } from "vitest";
import { haftaAnahtari, haftalikPlanKur, hedefAralik, hedefHafta, yenidenKurulmali, type PlanGirdisi } from "./haftalik-plan";
import type { StudyUnit, UnitProgress } from "./study-plan";
import gercekBirimler from "./__fixtures__/ybs-units.json";

const u = (id: string, ders: string, no: number, dakika: number, soru = 5): StudyUnit => ({
  id, ders_kodu: ders, baslik: `${ders}-${no}`, tip: "konu", dilim: "vize", katman: "cekirdek",
  tahmini_dakika: dakika, soru_degeri: soru, konu_no: no,
});
const bos = new Map<string, UnitProgress>();
const temel = (units: StudyUnit[], ek: Partial<PlanGirdisi> = {}): PlanGirdisi => ({
  units, ilerleme: bos, sinavTarihi: "2026-11-14", dilim: "vize",
  baslangic: "2026-10-05", bitis: "2026-10-11", ...ek,
});

describe("haftalık planlayıcı — kurallar (v4)", () => {
  const dort = ["A", "B", "C", "D"].flatMap((d) => [u(`${d}1`, d, 1, 40), u(`${d}2`, d, 2, 40), u(`${d}3`, d, 3, 40)]);

  it("günde 1 ya da 2 farklı ders; ikisi de olabiliyor", () => {
    const p = haftalikPlanKur(temel(dort, { gunlukDakika: 100, bosGun: "yok" }));
    expect(p.gunler).toHaveLength(7);
    const sayilar = new Set<number>();
    for (const g of p.gunler.filter((x) => x.tur === "calisma")) {
      expect(g.dersler.length).toBeGreaterThanOrEqual(1);
      expect(g.dersler.length).toBeLessThanOrEqual(2);
      expect(new Set(g.dersler.map((d) => d.ders_kodu)).size).toBe(g.dersler.length);
      sayilar.add(g.dersler.length);
    }
    expect(sayilar.has(2)).toBe(true);
  });

  it("büyük konular olan günde tek ders", () => {
    const p = haftalikPlanKur(temel([u("M1", "M", 1, 90), u("T1", "T", 1, 90)], { gunlukDakika: 90, bitis: "2026-10-05" }));
    expect(p.gunler[0].dersler).toHaveLength(1);
  });

  it("bir derse günde en fazla 2 konu", () => {
    const p = haftalikPlanKur(temel([1, 2, 3, 4].map((n) => u(`K${n}`, "K", n, 20)), { gunlukDakika: 120, bitis: "2026-10-05" }));
    expect(p.gunler[0].dersler[0].parcalar).toHaveLength(2);
  });

  it("aynı ders üst üste iki gün gelmez (başka ders varken)", () => {
    const p = haftalikPlanKur(temel(dort, { gunlukDakika: 60, bosGun: "yok" }));
    for (let i = 1; i < p.gunler.length; i++) {
      const dun = new Set(p.gunler[i - 1].dersler.map((d) => d.ders_kodu));
      expect(dun.has(p.gunler[i].dersler[0]?.ders_kodu)).toBe(false);
    }
  });

  it("konular dersin kendi sırasıyla gelir, bütçeyi çok aşan konu bölünür", () => {
    const p = haftalikPlanKur(temel([u("M1", "M", 1, 100), u("M2", "M", 2, 60), u("T1", "T", 1, 60)], { gunlukDakika: 60, bosGun: "yok" }));
    const m = p.gunler.flatMap((g) => g.dersler.filter((d) => d.ders_kodu === "M").flatMap((d) => d.parcalar));
    expect(m[0]).toMatchObject({ unit_id: "M1", dakika: 60, devam: false, bitiyor: false });
    expect(m[1]).toMatchObject({ unit_id: "M1", dakika: 40, devam: true, bitiyor: true });
    expect(m[2].unit_id).toBe("M2");
  });

  it("ikinci derse yarım konu konmaz", () => {
    const p = haftalikPlanKur(temel(dort, { gunlukDakika: 70, bosGun: "yok" }));
    for (const g of p.gunler) for (const d of g.dersler.slice(1).filter((x) => x.tur === "konu")) expect(d.parcalar.every((x) => x.bitiyor)).toBe(true);
  });

  it("hakim olunan konu plana girmez", () => {
    const ilerleme = new Map<string, UnitProgress>([["A1", { unit_id: "A1", durum: "hakim", gercek_dakika: 0 }]]);
    const p = haftalikPlanKur(temel(dort, { ilerleme }));
    const hepsi = p.gunler.flatMap((g) => g.dersler.flatMap((d) => d.parcalar.map((x) => x.unit_id)));
    expect(hepsi).not.toContain("A1");
  });

  it("notu düşük (hedefi yüksek) ders önce ve daha sık gelir (v5)", () => {
    const units = ["A", "B"].flatMap((d) => [1, 2, 3, 4].map((n) => u(`${d}${n}`, d, n, 60)));
    const hedefler = new Map([["A", 11], ["B", 16]]);
    const p = haftalikPlanKur(temel(units, { hedefler, baslangic: "2026-10-05", bitis: "2026-10-10", gunlukDakika: 60, bosGun: "yok" }));
    const anaDersler = p.gunler.filter((g) => g.tur === "calisma").map((g) => g.dersler[0].ders_kodu);
    expect(anaDersler[0]).toBe("B");
  });

  it("yük rahatsa pazarlar boş, gerideyse boş gün yok", () => {
    const az = haftalikPlanKur(temel(dort));
    expect(az.bos_gun).toBe(true);
    expect(az.gunler.find((g) => g.tarih === "2026-10-11")?.tur).toBe("bos");
    const cok = Array.from({ length: 9 }, (_, i) => [1, 2, 3, 4, 5].map((n) => u(`D${i}-${n}`, `D${i}`, n, 120, 4))).flat();
    const p = haftalikPlanKur(temel(cok));
    expect(p.bos_gun).toBe(false);
    expect(p.gunler.every((g) => g.tur === "calisma")).toBe(true);
  });

  it("sınavdan önceki son 4 gün yalnız tekrar, sınav günleri boş", () => {
    // Tekrar günü sabit: kurtarma kapalı (12 konu bir güne sığmazdı; kurtarma ayrı denenir).
    const p = haftalikPlanKur(temel(dort, { baslangic: "2026-11-09", bitis: "2026-11-15", tekrarGunu: 4 }));
    const turler = Object.fromEntries(p.gunler.map((g) => [g.tarih, g.tur]));
    expect(turler["2026-11-09"]).toBe("calisma");
    for (const t of ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"]) expect(turler[t]).toBe("tekrar");
    expect(turler["2026-11-14"]).toBe("sinav");
    expect(turler["2026-11-15"]).toBe("sinav");
    const tekrarGunu = p.gunler.find((g) => g.tarih === "2026-11-10")!;
    expect(tekrarGunu.dersler.every((d) => d.tur === "tekrar")).toBe(true);
  });
});

describe("v5: bütün konular, konu seçimi yok (2 Aralık)", () => {
  const cok = Array.from({ length: 9 }, (_, i) => [1, 2, 3, 4, 5].map((n) => u(`D${i}-${n}`, `D${i}`, n, 30 + n * 5, 4))).flat();
  const planlanan = (p: ReturnType<typeof haftalikPlanKur>) => new Set(p.gunler.flatMap((g) => g.dersler.filter((d) => d.tur === "konu").flatMap((d) => d.parcalar.map((x) => x.unit_id))));

  it("14 günden uzakta normal plan", () => {
    const p = haftalikPlanKur(temel(cok, { baslangic: "2026-10-26", bitis: "2026-11-01" }));
    expect(p.mod).toBe("normal");
    expect(p.hedef_soru).toBeNull();
    expect(p.birakilan).toHaveLength(0);
  });

  it("son düzlükte de hiçbir konu bırakılmaz", () => {
    const p = haftalikPlanKur(temel(cok, { baslangic: "2026-10-31", bitis: "2026-11-15" }));
    expect(p.mod).not.toBe("normal");
    expect(p.birakilan).toHaveLength(0);
    expect(p.hedef_soru).toBeNull();
    const pl = planlanan(p);
    for (const x of cok) expect(pl.has(x.id)).toBe(true);
    expect(p.uyarilar.join(" ")).not.toMatch(/bıraktım|geçme çizgisi|12 doğru/);
  });

  it("konular kendi sırasıyla gelir (kısa konu öne alınmaz)", () => {
    const units = [u("X1", "X", 1, 600, 5), u("X2", "X", 2, 30, 5), u("X3", "X", 3, 30, 5)];
    const p = haftalikPlanKur(temel(units, { baslangic: "2026-11-05", bitis: "2026-11-09", gunlukDakika: 40 }));
    const sira = p.gunler.flatMap((g) => g.dersler.flatMap((d) => d.tur === "konu" ? d.parcalar.map((x) => x.unit_id) : []));
    expect(sira[0]).toBe("X1");
  });

  it("Matematik'in sırası bozulmaz", () => {
    const units = [u("M1", "AAUF1105", 1, 120, 4), u("M2", "AAUF1105", 2, 30, 4), u("M3", "AAUF1105", 3, 30, 4), u("M4", "AAUF1105", 4, 30, 4)];
    const p = haftalikPlanKur(temel(units, { baslangic: "2026-11-05", bitis: "2026-11-09", gunlukDakika: 60 }));
    const sira = p.gunler.flatMap((g) => g.dersler.flatMap((d) => d.tur === "konu" ? d.parcalar.map((x) => x.unit_id) : []));
    expect(sira[0]).toBe("M1");
  });
});

describe("sıkışma: bütün konular günlere sığmıyor (v5)", () => {
  // 9 ders × 5 uzun konu, 8 gün kala hiç başlanmamış.
  const agir = Array.from({ length: 9 }, (_, i) => [1, 2, 3, 4, 5].map((n) => u(`D${i}-${n}`, `D${i}`, n, 120 + i * 20, 4))).flat();
  const p = haftalikPlanKur(temel(agir, { baslangic: "2026-11-06", bitis: "2026-11-15" }));

  it("sıkışma moduna girer, hiçbir konuyu bırakmaz ve söyler", () => {
    expect(p.mod).toBe("kurtarma");
    expect(p.hedef_soru).toBeNull();
    expect(p.uyarilar.join(" ")).toMatch(/Hiçbir konuyu bırakmadım/);
    const pl = new Set(p.gunler.flatMap((g) => g.dersler.filter((d) => d.tur === "konu").flatMap((d) => d.parcalar.map((x) => x.unit_id))));
    for (const x of agir) expect(pl.has(x.id)).toBe(true);
  });

  it("tekrar yalnız sınavdan önceki gün; öncesi çalışma", () => {
    expect(p.gunler.map((g) => g.tur)).toEqual(["calisma", "calisma", "calisma", "calisma", "calisma", "calisma", "calisma", "tekrar", "sinav", "sinav"]);
  });

  it("her konu parçası çıkmış sorularla başlar (kurtarma işaretli)", () => {
    const parcalar = p.gunler.filter((g) => g.tur === "calisma").flatMap((g) => g.dersler.flatMap((d) => d.parcalar));
    expect(parcalar.length).toBeGreaterThan(0);
    expect(parcalar.every((x) => x.kurtarma)).toBe(true);
  });

  it("sınava 4 gün kala (tekrar günlerinden sonra) da sıkışma sürer", () => {
    const gec = haftalikPlanKur(temel(agir, { baslangic: "2026-11-10", bitis: "2026-11-15" }));
    expect(gec.mod).toBe("kurtarma");
    expect(gec.gunler.map((g) => g.tur)).toEqual(["calisma", "calisma", "calisma", "tekrar", "sinav", "sinav"]);
  });

  it("Matematik ana ders olduğu gün üç konuya kadar ilerler", () => {
    const mat = [1, 2, 3, 4].map((n) => u(`AAUF1105-${n}`, "AAUF1105", n, 60, 5));
    const m = haftalikPlanKur(temel([...agir.filter((x) => ["D0", "D1", "D2"].includes(x.ders_kodu)), ...mat], { baslangic: "2026-11-09", bitis: "2026-11-15", hedefler: new Map([["AAUF1105", 16]]) }));
    const ilk = m.gunler.find((g) => g.dersler[0]?.ders_kodu === "AAUF1105")!;
    expect(ilk.dersler[0].parcalar.map((x) => x.unit_id)).toEqual(["AAUF1105-1", "AAUF1105-2", "AAUF1105-3"]);
  });

  it("iş sığıyorsa sıkışma yok", () => {
    const hafif = haftalikPlanKur(temel(agir.map((x) => ({ ...x, tahmini_dakika: 10 })), { baslangic: "2026-11-06", bitis: "2026-11-15" }));
    expect(hafif.mod).toBe("son-duzluk");
    expect(hafif.gunler.filter((g) => g.tur === "tekrar")).toHaveLength(4);
  });
});

describe("v5: kısa dersler plana girer, İngilizce yalnız son gün soru (Bera, 2 Aralık); oturumlar", () => {
  const k = (id: string, ders: string, no: number, dakika: number, katman: "cekirdek" | "kultur") => ({ ...u(id, ders, no, dakika, 4), katman });
  const units: StudyUnit[] = [
    ...["C1", "C2", "C3"].flatMap((d) => [1, 2, 3, 4, 5].map((n) => k(`${d}-${n}`, d, n, 150, "cekirdek"))),
    ...["K1", "K2"].flatMap((d) => [1, 2, 3, 4, 5].map((n) => k(`${d}-${n}`, d, n, 20, "kultur"))),
    ...[1, 2, 3, 4, 5].map((n) => k(`AYDİ111-${n}`, "AYDİ111", n, 60, "kultur")),
    ...["ATDİ107", "AATA107"].flatMap((d) => [1, 2, 3].map((n) => k(`${d}-${n}`, d, n, 30, "kultur"))),
  ];
  const oturumlar = new Map([
    ["K1", { tarih: "2026-11-14", oturum: 1 }], ["K2", { tarih: "2026-11-14", oturum: 1 }], ["AYDİ111", { tarih: "2026-11-14", oturum: 1 }],
    ["ATDİ107", { tarih: "2026-11-14", oturum: 1 }], ["AATA107", { tarih: "2026-11-14", oturum: 1 }],
    ["C1", { tarih: "2026-11-15", oturum: 1 }], ["C2", { tarih: "2026-11-15", oturum: 1 }], ["C3", { tarih: "2026-11-15", oturum: 1 }],
  ]);
  const p = haftalikPlanKur(temel(units, { baslangic: "2026-11-09", bitis: "2026-11-15", oturumlar }));
  const gun = (t: string) => p.gunler.find((g) => g.tarih === t)!;

  it("İngilizce dışında bütün konular planda; İngilizce'ye konu günü yok", () => {
    expect(p.mod).toBe("kurtarma");
    const pl = new Set(p.gunler.flatMap((g) => g.dersler.filter((d) => d.tur === "konu").flatMap((d) => d.parcalar.map((x) => x.unit_id))));
    for (const x of units) expect(pl.has(x.id)).toBe(x.ders_kodu !== "AYDİ111");
  });

  it("İngilizce yalnız sınavdan önceki son gün, tekrar (soru) olarak", () => {
    const gunleri = p.gunler.filter((g) => g.dersler.some((d) => d.ders_kodu === "AYDİ111"));
    expect(gunleri.map((g) => [g.tarih, g.dersler.find((d) => d.ders_kodu === "AYDİ111")!.tur])).toEqual([["2026-11-13", "tekrar"]]);
  });

  it("her ders, konuları sınavından önce biter", () => {
    for (const g of p.gunler) for (const d of g.dersler.filter((x) => x.tur === "konu")) {
      expect(g.tarih < oturumlar.get(d.ders_kodu)!.tarih).toBe(true);
    }
  });

  it("sınavdan önceki gün o sabahın bütün dersleri tekrar; ilk sınav günü öğleden sonra ertesi günün dersleri", () => {
    expect(gun("2026-11-13").tur).toBe("tekrar");
    expect(gun("2026-11-13").dersler.filter((d) => d.tur === "tekrar").map((d) => d.ders_kodu).sort()).toEqual(["AATA107", "ATDİ107", "AYDİ111", "K1", "K2"]);
    expect(gun("2026-11-14").tur).toBe("sinav");
    expect(gun("2026-11-14").dersler.filter((d) => d.tur === "tekrar").map((d) => d.ders_kodu)).toEqual(["C1", "C2", "C3"]);
    expect(gun("2026-11-15").dersler).toHaveLength(0);
  });
});

describe("v5: beyin sohbetinden gün kısıtları", () => {
  const dort = ["A", "B", "C", "D"].flatMap((d) => [u(`${d}1`, d, 1, 60), u(`${d}2`, d, 2, 60), u(`${d}3`, d, 3, 60)]);
  const kur = (kisitlar: Map<string, "bos" | "hafif">) => haftalikPlanKur(temel(dort, { kisitlar, bosGun: "yok", gunlukDakika: 120 }));
  const pl = (p: ReturnType<typeof haftalikPlanKur>) => p.gunler.flatMap((g) => g.dersler.flatMap((d) => d.parcalar.map((x) => x.unit_id)));

  it("çalışamam denen gün boş; konu atılmaz, başka güne kayar", () => {
    const p = kur(new Map([["2026-10-07", "bos"]]));
    const gun = p.gunler.find((g) => g.tarih === "2026-10-07")!;
    expect(gun.tur).toBe("bos");
    expect(gun.dersler).toHaveLength(0);
    const kisitsiz = kur(new Map());
    expect(pl(p).length).toBeGreaterThan(0);
    expect(new Set(pl(p)).size).toBeLessThanOrEqual(new Set(pl(kisitsiz)).size);
  });

  it("hafif gün tek ders, tek konu", () => {
    const p = kur(new Map([["2026-10-06", "hafif"]]));
    const gun = p.gunler.find((g) => g.tarih === "2026-10-06")!;
    expect(gun.tur).toBe("calisma");
    expect(gun.dersler).toHaveLength(1);
    expect(gun.dersler[0].parcalar).toHaveLength(1);
  });

  it("tekrar günlerine kısıt uygulanmaz", () => {
    const p = haftalikPlanKur(temel(dort, { baslangic: "2026-11-09", bitis: "2026-11-15", tekrarGunu: 4, kisitlar: new Map([["2026-11-11", "bos"]]) }));
    expect(p.gunler.find((g) => g.tarih === "2026-11-11")!.tur).toBe("tekrar");
  });
});

describe("İngilizce: normal son düzlükte de yalnız son gün (Bera, 2 Aralık)", () => {
  const units = [...["A", "B"].flatMap((d) => [1, 2].map((n) => u(`${d}${n}`, d, n, 30))), ...[1, 2, 3].map((n) => u(`AYDİ111-${n}`, "AYDİ111", n, 30))];
  const p = haftalikPlanKur(temel(units, { baslangic: "2026-11-02", bitis: "2026-11-15" }));
  it("konu günü yok, sınavdan önceki gün tekrar satırı var", () => {
    expect(p.gunler.some((g) => g.dersler.some((d) => d.ders_kodu === "AYDİ111" && d.tur === "konu"))).toBe(false);
    expect(p.gunler.filter((g) => g.dersler.some((d) => d.ders_kodu === "AYDİ111")).map((g) => g.tarih)).toEqual(["2026-11-13"]);
  });
});

describe("v5: ön tekrar (finalde)", () => {
  const f = (id: string, ders: string, no: number, dilim: "vize" | "final"): StudyUnit => ({ ...u(id, ders, no, 60), dilim });
  const units = [
    f("ybs:unit:AAUF1105:k2", "AAUF1105", 2, "vize"),
    f("ybs:unit:AAUF1105:k5", "AAUF1105", 5, "final"), f("ybs:unit:AAUF1105:k6", "AAUF1105", 6, "final"),
    f("ybs:unit:AAUF1103:k6", "AAUF1103", 6, "final"),
  ];
  const final = (ilerleme = bos) => haftalikPlanKur({ units, ilerleme, sinavTarihi: "2027-01-09", dilim: "final", baslangic: "2026-12-02", bitis: "2026-12-08", gunlukDakika: 60, bosGun: "yok" });
  const mat = (p: ReturnType<typeof haftalikPlanKur>) => p.gunler.flatMap((g) => g.dersler.filter((d) => d.ders_kodu === "AAUF1105").flatMap((d) => d.parcalar));

  it("final bütün dönemi kapsar: bitmemiş vize konusu tam konu olarak, kitap sırasıyla gelir (ANKUZEF, 2 Aralık)", () => {
    const m = mat(final());
    expect(m[0]).toMatchObject({ unit_id: "ybs:unit:AAUF1105:k2" });
    expect(m[0].on_tekrar).toBeUndefined();
    expect(m[1].unit_id).toBe("ybs:unit:AAUF1105:k5");
  });

  it("bitmiş vize konusu kısa tekrar olarak kendi sırasında gelir; Fonksiyonlar'ınki trigonometri/logaritma", () => {
    const hakim = new Map<string, UnitProgress>([["ybs:unit:AAUF1105:k2", { unit_id: "ybs:unit:AAUF1105:k2", durum: "hakim", gercek_dakika: 0, adimlar: { hakim: "2026-11-10T00:00:00Z" } }]]);
    const m = mat(final(hakim));
    expect(m[0]).toMatchObject({ unit_id: "ybs:unit:AAUF1105:k2", on_tekrar: true });
    expect(m[0].baslik).toMatch(/trigonometri/);
    expect(m[1].unit_id).toBe("ybs:unit:AAUF1105:k5");
  });

  it("ön tekrar bitince bir daha gelmez; vize konusunun hakim olması yetmez", () => {
    const hakim = new Map<string, UnitProgress>([["ybs:unit:AAUF1105:k2", { unit_id: "ybs:unit:AAUF1105:k2", durum: "hakim", gercek_dakika: 0, adimlar: { hakim: "2026-11-10T00:00:00Z" } }]]);
    expect(mat(final(hakim))[0].on_tekrar).toBe(true);
    const bitti = new Map<string, UnitProgress>([["ybs:unit:AAUF1105:k2", { unit_id: "ybs:unit:AAUF1105:k2", durum: "hakim", gercek_dakika: 0, adimlar: { hakim: "x", ontekrar: "2026-12-02T10:00:00Z" } as never }]]);
    expect(mat(final(bitti)).some((x) => x.on_tekrar)).toBe(false);
  });

  it("vizede ön tekrar yok", () => {
    const p = haftalikPlanKur({ units, ilerleme: bos, sinavTarihi: "2026-11-14", dilim: "vize", baslangic: "2026-11-02", bitis: "2026-11-03", gunlukDakika: 60 });
    expect(p.gunler.flatMap((g) => g.dersler.flatMap((d) => d.parcalar)).some((x) => x.on_tekrar)).toBe(false);
  });
});

describe("haftalık planlayıcı — gerçek 9 ders", () => {
  const units = gercekBirimler as StudyUnit[];

  it("5 Ekim'den sınava kadar 8 dersin hepsi konu günü alıyor (İngilizce yalnız son gün soru), kırıntı yok", () => {
    const p = haftalikPlanKur({ units, ilerleme: bos, sinavTarihi: "2026-11-14", dilim: "vize", baslangic: "2026-10-05", bitis: "2026-11-13" });
    const calisma = p.gunler.filter((g) => g.tur === "calisma");
    expect(calisma.length).toBeGreaterThanOrEqual(30);
    const dersler = new Set(calisma.flatMap((g) => g.dersler.map((d) => d.ders_kodu)));
    expect(dersler.size).toBe(8);
    expect(dersler.has("AYDİ111")).toBe(false);
    // İlk iki hafta sekiz dersin hepsi en az bir kez geliyor.
    const ilk = new Set(calisma.slice(0, 12).flatMap((g) => g.dersler.map((d) => d.ders_kodu)));
    expect(ilk.size).toBe(8);
    for (const g of calisma) for (const d of g.dersler) for (const x of d.parcalar) expect(x.dakika).toBeGreaterThanOrEqual(10);
  });
});

describe("hedef hafta", () => {
  it("hafta içinde bugünden pazara", () => {
    expect(hedefHafta(new Date(2026, 9, 7, 10))).toEqual({ hafta: "2026-10-05", baslangic: "2026-10-07", bitis: "2026-10-11" });
  });
  it("pazar 21:00'den önce bu hafta", () => {
    expect(hedefHafta(new Date(2026, 9, 11, 20, 59)).hafta).toBe("2026-10-05");
  });
  it("pazar 21:00'den sonra gelecek hafta", () => {
    expect(hedefHafta(new Date(2026, 9, 11, 21, 0))).toEqual({ hafta: "2026-10-12", baslangic: "2026-10-12", bitis: "2026-10-18" });
  });
});

describe("sınav haftası ve oturumlar (Faz H)", () => {
  const sekiz = ["A", "B", "C", "D", "E", "F", "G", "H"].flatMap((d) => [u(`${d}1`, d, 1, 60)]);
  // Tekrar günü sabit: kurtarma modu kapalı (bu iş bir güne sığmazdı).
  const haftasi = (ek: Partial<PlanGirdisi> = {}) => haftalikPlanKur(temel(sekiz, { baslangic: "2026-11-09", bitis: "2026-11-15", tekrarGunu: 4, ...ek }));

  it("son 4 gün tekrar, sınav günleri boş", () => {
    const p = haftasi();
    expect(p.gunler.map((g) => g.tur)).toEqual(["calisma", "tekrar", "tekrar", "tekrar", "tekrar", "sinav", "sinav"]);
  });

  it("aynı oturumdaki dersler aynı tekrar gününde; en erken oturum en son gün", () => {
    const oturumlar = new Map([
      ["A", { tarih: "2026-11-14", oturum: 1 }], ["E", { tarih: "2026-11-14", oturum: 1 }],
      ["B", { tarih: "2026-11-14", oturum: 2 }], ["F", { tarih: "2026-11-14", oturum: 2 }],
      ["C", { tarih: "2026-11-15", oturum: 1 }], ["G", { tarih: "2026-11-15", oturum: 1 }],
      ["D", { tarih: "2026-11-15", oturum: 2 }], ["H", { tarih: "2026-11-15", oturum: 2 }],
    ]);
    const tekrar = haftasi({ oturumlar }).gunler.filter((g) => g.tur === "tekrar").map((g) => g.dersler.map((d) => d.ders_kodu).sort().join(""));
    expect(tekrar).toEqual(["DH", "CG", "BF", "AE"]);
  });

  it("hafta ortasında yeniden planlansa da tekrar günleri aynı dersleri alır", () => {
    const tekrarlar = (gunler: ReturnType<typeof haftasi>["gunler"]) => gunler.map((g) => g.dersler.filter((d) => d.tur === "tekrar").map((d) => d.ders_kodu));
    const tam = haftasi().gunler.filter((g) => g.tarih >= "2026-11-12");
    const yarim = haftasi({ baslangic: "2026-11-12" }).gunler;
    expect(tekrarlar(yarim)).toEqual(tekrarlar(tam));
  });
});

describe("son düzlük aralığı ve yeniden kurma (v4)", () => {
  it("sınava 14 günden fazla varken normal hafta", () => {
    expect(hedefAralik(new Date(2026, 9, 26, 10), "2026-11-14")).toMatchObject({ sonDuzluk: false, bitis: "2026-11-01" });
  });
  it("sınava 14 gün kala aralık sınavın son gününe uzar", () => {
    expect(hedefAralik(new Date(2026, 9, 31, 10), "2026-11-14")).toEqual({ hafta: "2026-10-26", baslangic: "2026-10-31", bitis: "2026-11-15", sonDuzluk: true });
  });
  it("satır haftası günün pazartesisi", () => {
    expect(haftaAnahtari("2026-11-08")).toBe("2026-11-02");
    expect(haftaAnahtari("2026-11-09")).toBe("2026-11-09");
  });
  const temelK = { bugun: "2026-10-28", sonDuzluk: false, haftaVar: true, sinavaUzaniyor: false, sonKurulum: "2026-10-26T08:00:00Z", sonIlerleme: null };
  it("plan yoksa kurulur", () => {
    expect(yenidenKurulmali({ ...temelK, haftaVar: false })).toBe("yeni-hafta");
  });
  it("son düzlük başladı, plan sınava uzanmıyor → son düzlük planı", () => {
    expect(yenidenKurulmali({ ...temelK, sonDuzluk: true })).toBe("son-duzluk");
  });
  it("son düzlükte her gün bir kez tazelenir", () => {
    const k = { ...temelK, sonDuzluk: true, sinavaUzaniyor: true };
    expect(yenidenKurulmali(k)).toBe("gunluk");
    expect(yenidenKurulmali({ ...k, sonKurulum: "2026-10-28T06:00:00" })).toBeNull();
  });
  it("eski kurallarla kurulmuş plan bir kez yenilenir", () => {
    expect(yenidenKurulmali({ ...temelK, surumAni: "2026-10-27T00:00:00Z" })).toBe("yeni-hafta");
    expect(yenidenKurulmali({ ...temelK, surumAni: "2026-10-25T00:00:00Z" })).toBeNull();
  });
  it("3 gündür işaret yoksa geri dönüş; işaret varsa dokunulmaz", () => {
    expect(yenidenKurulmali({ ...temelK, bugun: "2026-10-28" })).toBeNull();
    expect(yenidenKurulmali({ ...temelK, bugun: "2026-10-29" })).toBe("geri-donus");
    expect(yenidenKurulmali({ ...temelK, bugun: "2026-10-29", sonIlerleme: "2026-10-27T12:00:00Z" })).toBeNull();
  });
});
