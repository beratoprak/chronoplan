import { describe, expect, it } from "vitest";
import { gerekenDogru, gerekenFinalPuani, hedefDogru, hedefHaritasi, VARSAYILAN_HEDEF } from "./final-hedef";

describe("final hedefi (v5, 2 Aralık)", () => {
  it("Bera'nın vize notlarıyla gereken doğru", () => {
    // İşletme/Bilgi Yön. 80, İnkılap 75 → 10; E-Tic/İng 70 → 11; BİT 65 → 12; Mat 55 → 13; Türk Dili 45 → 14; İktisat 40 → 15.
    expect([80, 75, 70, 65, 55, 45, 40].map(gerekenDogru)).toEqual([10, 10, 11, 12, 13, 14, 15]);
    expect(gerekenFinalPuani(40)).toBe(74);
    expect(gerekenFinalPuani(100)).toBe(50);
  });
  it("hedef = gereken + 1, en çok 20; not yoksa varsayılan", () => {
    expect(hedefDogru(40)).toBe(16);
    expect(hedefDogru(0)).toBe(20);
    expect(hedefDogru(null)).toBe(VARSAYILAN_HEDEF);
    expect(VARSAYILAN_HEDEF).toBe(13);
    expect(hedefHaritasi([{ ders_kodu: "AAUF1101", vize: 40 }]).get("AAUF1101")).toBe(16);
  });
});

import { boyutla, hizSinirla, kapsamda } from "./final-hedef";

describe("final kapsamı ve sayfa+hız ölçüsü (2 Aralık)", () => {
  it("finalde vize konuları da kapsamda; vizede final konuları değil", () => {
    expect(kapsamda({ dilim: "vize" }, "final")).toBe(true);
    expect(kapsamda({ dilim: "final" }, "final")).toBe(true);
    expect(kapsamda({ dilim: "final" }, "vize")).toBe(false);
    expect(kapsamda({ dilim: null }, "final")).toBe(false);
  });
  it("büyüklük sayfadan; sayfası olmayan dersin ortalamasını alır; hız çarpar", () => {
    const u = [
      { ders_kodu: "A", tahmini_dakika: 99, sayfa: 20, tip: "konu" },
      { ders_kodu: "A", tahmini_dakika: 99, sayfa: 40, tip: "konu" },
      { ders_kodu: "A", tahmini_dakika: 99, sayfa: null, tip: "konu" },
      { ders_kodu: "B", tahmini_dakika: 50, sayfa: null, tip: "konu" },
    ];
    expect(boyutla(u).map((x) => x.tahmini_dakika)).toEqual([60, 120, 90, 50]);
    expect(boyutla(u, new Map([["A", 1.5]])).map((x) => x.tahmini_dakika)).toEqual([90, 180, 135, 50]);
  });
  it("hız 0,5 ile 2 arasında kalır", () => {
    expect(hizSinirla(3)).toBe(2);
    expect(hizSinirla(0.1)).toBe(0.5);
    expect(hizSinirla(1.25)).toBe(1.25);
  });
});
