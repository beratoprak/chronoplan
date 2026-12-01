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
