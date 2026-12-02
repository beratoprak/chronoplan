import { describe, expect, it } from "vitest";
import { buHaftaKonusuldu, cevabiTemizle, eylemleriDenetle, konuKimligi, reddedilenSayisi, eylemYazisi, onumuzdekiGunler, sohbetIstemi, type SohbetBaglami } from "./beyin-sohbet";

const konular = new Map([
  ["ybs:unit:AAUF1105:k5", { baslik: "5-Türev", ders_kodu: "AAUF1105", bitti: false }],
  ["ybs:unit:AAUF1105:k6", { baslik: "6-Türevin Uygulamaları", ders_kodu: "AAUF1105", bitti: true }],
]);
const o = { konular, bugun: "2026-12-06", sinavTarihi: "2027-01-09", kisitlar: new Map([["2026-12-10", "bos" as const]]) };

describe("beynin istediği değişiklikler kodla süzülür", () => {
  it("bilinen, bitmemiş konu bitti olur; bilinmeyen ve zaten bitmiş düşer", () => {
    const e = eylemleriDenetle([
      { tur: "bitti", unit_id: "ybs:unit:AAUF1105:k5" },
      { tur: "bitti", unit_id: "ybs:unit:AAUF1105:k6" },
      { tur: "bitti", unit_id: "uydurma" },
      { tur: "bitti", unit_id: "ybs:unit:AAUF1105:k5" },
    ], o);
    expect(e).toEqual([{ tur: "bitti", unit_id: "ybs:unit:AAUF1105:k5", baslik: "5-Türev", ders_kodu: "AAUF1105" }]);
  });

  it("gün: geçmiş, sınav günü ve sonrası, bozuk tarih düşer", () => {
    const e = eylemleriDenetle([
      { tur: "bos_gun", tarih: "2026-12-08", neden: "iş" },
      { tur: "bos_gun", tarih: "2026-12-05" },
      { tur: "hafif_gun", tarih: "2027-01-09" },
      { tur: "hafif_gun", tarih: "8 Aralık" },
      { tur: "hafif_gun", tarih: "2026-12-08" },
    ], o);
    expect(e).toEqual([{ tur: "bos_gun", tarih: "2026-12-08", neden: "iş" }]);
  });

  it("kısıt yalnız varsa kaldırılır; konu ya da ders bırakma diye bir eylem yok", () => {
    expect(eylemleriDenetle([{ tur: "kisit_kaldir", tarih: "2026-12-11" }], o)).toEqual([]);
    expect(eylemleriDenetle([{ tur: "kisit_kaldir", tarih: "2026-12-10" }], o)).toEqual([{ tur: "kisit_kaldir", tarih: "2026-12-10" }]);
    expect(eylemleriDenetle([{ tur: "konu_birak", unit_id: "ybs:unit:AAUF1105:k5" }, null, "x"], o)).toEqual([]);
    expect(eylemleriDenetle("bozuk", o)).toEqual([]);
  });
});

describe("istem", () => {
  const b: SohbetBaglami = {
    bugun: "2026-12-06", sinav: { ad: "Güz final", tarih: "2027-01-09" },
    dersler: [{ kod: "AAUF1105", ad: "Matematik I", vize: 55, gereken: 13, hedef: 14, konular: [{ id: "ybs:unit:AAUF1105:k5", baslik: "5-Türev", bitti: false }] }],
    plan: ["2026-12-07: Matematik I: 5-Türev"], kisitlar: [], gecenHafta: [], araGun: 4, gecmis: [],
  };

  it("açılışta haftayı sorar, eylem istemez; konu kimlikleri ve v5 kuralı istemde", () => {
    const i = sohbetIstemi(b, null);
    expect(i.sistem).toMatch(/sohbetini AÇMAK/);
    expect(i.sistem).toMatch(/Bu mesajda eylem ekleme/);
    expect(i.sistem).toMatch(/asla 'yetecek kadar konu seç'/);
    expect(i.metin).toMatch(/\[ybs:unit:AAUF1105:k5\] 5-Türev/);
    expect(i.metin).toMatch(/finalde en az 13 doğru/);
    expect(i.metin).toMatch(/4 gündür hiç işaret yapmadı/);
    expect(i.metin).toMatch(/2026-12-08 Salı/);
  });

  it("mesaja cevapta son mesaj istemde", () => {
    expect(sohbetIstemi(b, "Türev'i bitirdim").metin).toMatch(/Bera'nın son mesajı: Türev'i bitirdim/);
  });
});

describe("yardımcılar", () => {
  it("önümüzdeki günler bugün ve yarınla", () => {
    expect(onumuzdekiGunler("2026-12-06", 2)).toBe("2026-12-06 Pazar (bugün), 2026-12-07 Pazartesi (yarın)");
  });
  it("cevap temizlenir, boşsa null", () => {
    expect(cevabiTemizle("**Merhaba** Bera\n\n\n# selam")).toBe("Merhaba Bera\n\nselam");
    expect(cevabiTemizle("")).toBeNull();
  });
  it("eylem yazısı", () => {
    expect(eylemYazisi({ tur: "bitti", unit_id: "x", baslik: "5-Türev", ders_kodu: "M" })).toBe("5-Türev — bitti işaretlendi");
    expect(eylemYazisi({ tur: "bos_gun", tarih: "2026-12-08" })).toBe("8.12 Salı boş gün");
  });
  it("bu hafta beyinle konuşuldu mu (pazartesiden beri beyin mesajı)", () => {
    expect(buHaftaKonusuldu([{ rol: "beyin", olusturma: "2026-11-30T10:00:00Z" }], "2026-12-06")).toBe(true);
    expect(buHaftaKonusuldu([{ rol: "beyin", olusturma: "2026-11-29T10:00:00Z" }], "2026-12-06")).toBe(false);
    expect(buHaftaKonusuldu([{ rol: "ogrenci", olusturma: "2026-12-06T10:00:00Z" }], "2026-12-06")).toBe(false);
  });
});

describe("bozuk kimlik onarımı (2 Aralık kuru denemesi)", () => {
  const k = new Map([["ybs:unit:X:k1", 1], ["ybs:unit:X:k10", 1], ["ybs:unit:X:k5", 1]]);
  it("sonuna harf eklenmiş kimlik tanınır; rakam eklenmiş başka konuya kaymaz", () => {
    expect(konuKimligi("ybs:unit:X:k5Endpoint", k)).toBe("ybs:unit:X:k5");
    expect(konuKimligi("ybs:unit:X:k10", k)).toBe("ybs:unit:X:k10");
    expect(konuKimligi("ybs:unit:X:k12", k)).toBeNull();
    expect(konuKimligi("baska", k)).toBeNull();
  });
  it("uygulanamayan istek sayılır", () => {
    const ham = [{ tur: "bitti", unit_id: "yok" }, { tur: "bos_gun", tarih: "2026-12-08" }, { tur: "bos_gun", tarih: "2026-12-08" }];
    expect(reddedilenSayisi(ham, [{ tur: "bos_gun", tarih: "2026-12-08" }])).toBe(1);
    expect(eylemleriDenetle([{ tur: "bitti", unit_id: "ybs:unit:AAUF1105:k5Endpoint" }], o)).toHaveLength(1);
  });
});

describe("hız (v19: 'uzun/kısa sürüyor')", () => {
  const d = { ...o, dersler: new Map([["AAUF1105", "Matematik I"]]) };
  it("bilinen ders ve geçerli yön kabul edilir; bilinmeyen ders ya da yön düşer", () => {
    expect(eylemleriDenetle([{ tur: "hiz", ders_kodu: "AAUF1105", yon: "uzun" }], d)).toEqual([{ tur: "hiz", ders_kodu: "AAUF1105", ad: "Matematik I", yon: "uzun" }]);
    expect(eylemleriDenetle([{ tur: "hiz", ders_kodu: "YOK", yon: "uzun" }, { tur: "hiz", ders_kodu: "AAUF1105", yon: "cok" }], d)).toEqual([]);
  });
  it("yazısı saat söylemez", () => {
    const y = eylemYazisi({ tur: "hiz", ders_kodu: "AAUF1105", ad: "Matematik I", yon: "uzun" });
    expect(y).toMatch(/Matematik I: konular uzun sürüyor/);
    expect(y).not.toMatch(/saat|dakika|dk/);
  });
});
