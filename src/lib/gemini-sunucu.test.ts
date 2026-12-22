import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiHatasi, geminiSor, MODEL_SURESI, MODELLER } from "./gemini-sunucu";

const istek = { anahtar: "k", sistem: "s", metin: "m", sema: {} };
const tamam = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"cevap":"merhaba"}' }] } }] }));

afterEach(() => { vi.restoreAllMocks(); });

describe("Gemini yedek modeller", () => {
  it("önce en ucuz yeni model sorulur", async () => {
    const r = await geminiSor({ ...istek, fetch: async () => tamam() });
    expect(r).toEqual({ model: "gemini-3.5-flash-lite", yanit: { cevap: "merhaba" } });
  });

  it("ilk modeller süre sonuna kadar takılsa da son modele sıra gelir", async () => {
    let simdi = 0;
    vi.spyOn(Date, "now").mockImplementation(() => simdi);
    const sureler = vi.spyOn(AbortSignal, "timeout");
    let n = 0;
    const r = await geminiSor({ ...istek, fetch: async () => {
      if (++n < MODELLER.length) { simdi += MODEL_SURESI; throw new DOMException("süre", "TimeoutError"); }
      return tamam();
    } });
    expect(r.model).toBe(MODELLER[MODELLER.length - 1]);
    expect(sureler.mock.calls.map(([ms]) => ms)).toEqual(MODELLER.map(() => MODEL_SURESI));
  });

  it("hepsi meşgulse her modelin hatası yazılır", async () => {
    const s = geminiSor({ ...istek, fetch: async () => new Response("{}", { status: 503 }) });
    await expect(s).rejects.toThrow(GeminiHatasi);
    await expect(s).rejects.toThrow(MODELLER.map((m) => `${m}: 503`).join("; "));
  });
});
