"use client";

// Beyinle sohbet (Plan v5, 2 Aralık 2026). Bera: "her hafta pazar günü
// beyinle Epoche'de konuşayım; işaretlemeyi unuttuğumu söylersem işaretlesin,
// söylediklerime göre plan değişsin." Karar: sohbet her gün açık, pazar günü
// öne çıkar ve beyin ilk soruyu sorar. Beynin yaptığı her değişiklik mesajın
// altında yazılı, "Geri al" ile geri alınır. Plan değişince yeniden kurulur.

import { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { Brain, Loader2, Send, Undo2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buHaftaKonusuldu, eylemYazisi, type SohbetMesaji } from "@/lib/beyin-sohbet";

const GOSTERILEN = 40;

export function BeyinSohbeti({ userId, onPlanDegisti }: {
  userId: string;
  /** Beyin bir şey değiştirdi (işaret, gün): plan yeniden kurulmalı. */
  onPlanDegisti: () => Promise<void> | void;
}) {
  const [mesajlar, setMesajlar] = useState<SohbetMesaji[] | null>(null);
  const [yazi, setYazi] = useState("");
  const [mesgul, setMesgul] = useState<"gonder" | "baslat" | string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [acik, setAcik] = useState(false);
  const liste = useRef<HTMLDivElement>(null);
  const bugun = format(new Date(), "yyyy-MM-dd");
  const pazar = new Date().getDay() === 0;

  const yukle = useCallback(async () => {
    const { data, error } = await supabase.from("ybs_beyin_mesaj").select("*").eq("user_id", userId)
      .order("olusturma", { ascending: false }).limit(GOSTERILEN);
    if (error) {
      // Tablo henüz kurulmadıysa kart sessizce bilgilendirir.
      setHata(/does not exist|schema cache/.test(error.message) ? "Sohbet için veritabanı güncellemesi bekleniyor (migration v18)." : error.message);
      setMesajlar([]);
      return;
    }
    setMesajlar(((data ?? []) as SohbetMesaji[]).reverse());
  }, [userId]);

  useEffect(() => { void yukle(); }, [yukle]);
  useEffect(() => { liste.current?.scrollTo({ top: liste.current.scrollHeight }); }, [mesajlar, acik]);

  const konusuldu = mesajlar ? buHaftaKonusuldu(mesajlar, bugun) : true;
  const onde = pazar && !konusuldu;

  const iste = async (govde: Record<string, unknown>, tur: string) => {
    setMesgul(tur);
    setHata(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Oturum yok; yeniden giriş yap.");
      const res = await fetch("/api/beyin", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(govde),
      });
      const veri = await res.json().catch(() => ({})) as { mesajlar?: SohbetMesaji[]; planYenile?: boolean; geriAlinan?: string | null; error?: string };
      if (!res.ok) throw new Error(veri.error ?? `Beyin cevap veremedi (${res.status})`);
      setMesajlar((m) => {
        const yeni = (m ?? []).map((x) => (x.id === veri.geriAlinan ? { ...x, geri_alindi: true } : x));
        return [...yeni, ...(veri.mesajlar ?? [])].slice(-GOSTERILEN);
      });
      setAcik(true);
      if (veri.planYenile) await onPlanDegisti();
      return true;
    } catch (e) {
      setHata(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setMesgul(null);
    }
  };

  const gonder = async () => {
    const m = yazi.trim();
    if (!m || mesgul) return;
    if (await iste({ mesaj: m }, "gonder")) setYazi("");
  };

  const son = mesajlar?.filter((m) => m.rol === "beyin").at(-1);
  const gorunen = acik ? mesajlar ?? [] : [];

  return (
    <section
      className="cp-card p-4 sm:p-5"
      aria-labelledby="beyin-baslik"
      style={onde ? { outline: "1.5px solid color-mix(in srgb, var(--tag-school) 55%, transparent)" } : undefined}
    >
      <div className="flex items-center gap-2 mb-1">
        <Brain size={17} style={{ color: "var(--tag-school)" }} />
        <h2 id="beyin-baslik" className="text-[15px] font-semibold flex-1">{onde ? "Bu haftanın sohbeti" : "Beyinle konuş"}</h2>
        {(mesajlar?.length ?? 0) > 0 && (
          <button onClick={() => setAcik(!acik)} className="cp-btn cp-btn-ghost text-[11px] min-h-9" aria-expanded={acik}>
            {acik ? "Kapat" : "Konuşmayı aç"}
          </button>
        )}
      </div>
      <p className="text-[11px] mb-3" style={{ color: "var(--text-tertiary)" }}>
        {onde
          ? "Pazar: haftayı birlikte gözden geçirelim. Bitirip işaretlemeyi unuttuğun konuyu, çalışamayacağın günü yaz; planı ona göre kurarım."
          : "İstediğin an yaz: \"Türev'i bitirdim\", \"salı çalışamam\", \"perşembe az vaktim var\". Değiştirdiğim her şeyi altında yazarım, geri alabilirsin."}
      </p>

      {!acik && son && (
        <p className="text-[12px] leading-relaxed rounded-xl px-3 py-2 mb-3 line-clamp-3" style={{ background: "var(--surface-sunken)", color: "var(--text-secondary)" }}>
          {son.metin}
        </p>
      )}

      {gorunen.length > 0 && (
        <div ref={liste} className="max-h-[420px] overflow-y-auto space-y-2 mb-3 pr-1" role="log" aria-live="polite">
          {gorunen.map((m) => (
            <div key={m.id} className={`flex ${m.rol === "ogrenci" ? "justify-end" : "justify-start"}`}>
              <div
                className="max-w-[88%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed whitespace-pre-line"
                style={m.rol === "ogrenci"
                  ? { background: "var(--tag-school-bg)", color: "var(--text-primary)" }
                  : { background: "var(--surface-sunken)", color: "var(--text-primary)" }}
              >
                {m.metin}
                {m.eylemler.length > 0 && (
                  <div className="mt-2 pt-2 space-y-1" style={{ borderTop: "0.5px solid var(--border-default)" }}>
                    {m.eylemler.map((e, i) => (
                      <p key={i} className="text-[11px]" style={{ color: m.geri_alindi ? "var(--text-tertiary)" : "var(--priority-low-text)", textDecoration: m.geri_alindi ? "line-through" : undefined }}>
                        ✓ {eylemYazisi(e)}
                      </p>
                    ))}
                    {m.geri_alindi
                      ? <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>Geri alındı.</p>
                      : (
                        <button onClick={() => void iste({ geriAl: m.id }, m.id)} disabled={Boolean(mesgul)} className="cp-btn cp-btn-ghost text-[11px] min-h-8 px-2 disabled:opacity-50">
                          {mesgul === m.id ? <Loader2 size={12} className="animate-spin" /> : <Undo2 size={12} />}Geri al
                        </button>
                      )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {onde && !mesajlar?.some((m) => m.rol === "beyin" && m.olusturma.slice(0, 10) === bugun) && (
        <button onClick={() => void iste({ baslat: true }, "baslat")} disabled={Boolean(mesgul)} className="cp-btn cp-btn-primary min-h-11 mb-3 disabled:opacity-50">
          {mesgul === "baslat" ? <Loader2 size={14} className="animate-spin" /> : <Brain size={14} />}Sohbeti başlat
        </button>
      )}

      <form onSubmit={(e) => { e.preventDefault(); void gonder(); }} className="flex gap-2 items-end">
        <label htmlFor="beyin-mesaj" className="sr-only">Beyne yaz</label>
        <textarea
          id="beyin-mesaj"
          value={yazi}
          onChange={(e) => setYazi(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void gonder(); } }}
          rows={2}
          maxLength={1500}
          placeholder="Bu hafta neler yaptın, neyi bitirdin, hangi gün çalışamazsın?"
          className="flex-1 rounded-xl px-3 py-2 text-[13px] resize-none min-h-11"
          style={{ background: "var(--surface-raised)", border: "1px solid var(--border-default)" }}
        />
        <button type="submit" disabled={!yazi.trim() || Boolean(mesgul)} className="cp-btn cp-btn-primary min-h-11 px-3 disabled:opacity-40" aria-label="Gönder">
          {mesgul === "gonder" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        </button>
      </form>
      {mesgul === "gonder" && <p className="text-[11px] mt-2" style={{ color: "var(--text-tertiary)" }}>Beyin düşünüyor…</p>}
      {hata && <p className="text-[11px] mt-2" role="alert" style={{ color: "var(--priority-high-text)" }}>{hata}</p>}
    </section>
  );
}
