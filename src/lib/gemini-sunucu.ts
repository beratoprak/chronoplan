// Gemini istemcisi — yalnız sunucuda (/api/beyin). YBS motorundaki
// `src/lib/gemini.js`'in kısa ikizi: ücretsiz katmanda cevap veren modeller
// sırayla denenir; meşgul (503) ya da kotası dolan (429) modelde sıradakine
// geçilir. Yanıt JSON şemasıyla istenir. Anahtar (GEMINI_API_KEY) tarayıcıya gitmez.

// 22 Aralık 2026 (Bera): önce en ucuz yeni model. gemini-3.5-flash listeden çıktı,
// Google onu zaten 3.6-flash'a yönlendiriyor.
export const MODELLER = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"];
/** Tek modelin en uzun bekleme süresi (ms): 45 sn'lik toplam sürede dört modele de sıra gelir. */
export const MODEL_SURESI = 11000;
const KOK = "https://generativelanguage.googleapis.com/v1beta";

export class GeminiHatasi extends Error {}

export async function geminiSor<T>(o: {
  anahtar: string; sistem: string; metin: string; sema: object; sicaklik?: number;
  /** Bütün denemeler için üst sınır (ms); Vercel işlevi 60 sn'de kesilir. */
  sure?: number; fetch?: typeof fetch;
}): Promise<{ model: string; yanit: T }> {
  const getir = o.fetch ?? fetch;
  const bitis = Date.now() + (o.sure ?? 45000);
  const govde = JSON.stringify({
    systemInstruction: { parts: [{ text: o.sistem }] },
    contents: [{ role: "user", parts: [{ text: o.metin }] }],
    generationConfig: { temperature: o.sicaklik ?? 0.5, responseMimeType: "application/json", responseSchema: o.sema },
  });
  const hatalar: string[] = [];
  for (const model of MODELLER) {
    const kalan = bitis - Date.now();
    if (kalan < 3000) break;
    let res: Response;
    try {
      res = await getir(`${KOK}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": o.anahtar, "content-type": "application/json" },
        body: govde,
        signal: AbortSignal.timeout(Math.min(kalan, MODEL_SURESI)),
      });
    } catch (e) {
      hatalar.push(`${model}: ${e instanceof Error ? e.name : "ağ"}`);
      continue;
    }
    const veri = await res.json().catch(() => ({})) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    if (res.ok) {
      const yazi = veri.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
      if (!yazi) { hatalar.push(`${model}: boş`); continue; }
      try { return { model, yanit: JSON.parse(yazi) as T }; } catch { hatalar.push(`${model}: JSON bozuk`); continue; }
    }
    if (res.status === 401 || res.status === 403) throw new GeminiHatasi(`Gemini anahtarı reddedildi (${res.status})`);
    hatalar.push(`${model}: ${res.status}`);
  }
  throw new GeminiHatasi(`Gemini yanıt vermedi: ${hatalar.join("; ")}`);
}
