import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DurumGrafigi } from "./DurumGrafigi";
import type { DersDurumu } from "@/lib/ders-paneli";

const ders: DersDurumu = {
  kod: "MAT", toplam_konu: 5, gereken: 13, hedef: 14,
  sayac: { bitti: 2, planda: 1, basladin: 0, dokunulmadi: 2 },
  konular: [
    { id: "a", baslik: "1-Kümeler", konu_no: 1, hal: "bitti" },
    { id: "b", baslik: "2-Fonksiyonlar", konu_no: 2, hal: "bitti" },
    { id: "c", baslik: "3-Limit", konu_no: 3, hal: "planda", planTarihi: "2026-11-12" },
    { id: "d", baslik: "4-Süreklilik", konu_no: 4, hal: "dokunulmadi" },
    { id: "e", baslik: "5-Türev", konu_no: 5, hal: "dokunulmadi" },
  ],
};

describe("durum grafiği", () => {
  it("özet sayılar, ders çubuğu ve nottan hedef yazısı çizilir; eşik dili yok (v5)", () => {
    const html = renderToStaticMarkup(createElement(DurumGrafigi, { durumlar: [ders], dersAdi: () => "Matematik I", dilimAdi: "Vize", onDers: () => {} }));
    expect(html).toContain("Vizedeki durumun");
    expect(html).toContain("2/5 konu bitti");
    expect(html).toContain("Matematik I");
    expect(html).toContain("finalde en az 13 doğru · hedef 14");
    expect(html).not.toMatch(/eşik|12 doğru/);
    expect(html).toContain("Planda olmayan 2 konu");
  });
  it("veri yoksa hiçbir şey çizmez", () => {
    expect(renderToStaticMarkup(createElement(DurumGrafigi, { durumlar: [], dersAdi: (k) => k, dilimAdi: "Vize", onDers: () => {} }))).toBe("");
  });
});
