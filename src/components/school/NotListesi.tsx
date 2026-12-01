"use client";

// Notlarım (v5, 2 Aralık — Bera: "derslerin listesi olsun, alt alta tek tek
// gireyim; açıp tıklayınca zor oluyor"). Dokuz ders alt alta: vize ve final
// kutusu, tek Kaydet. Ders sayfasındaki giriş de duruyor; ikisi aynı satıra
// yazar. Her satırda nottan çıkan hedef: finalde gereken puan / doğru.

import { useEffect, useMemo, useState } from "react";
import { GraduationCap, Save } from "lucide-react";
import { saveSchoolGrade, type SchoolCourse, type SchoolGrade } from "@/lib/school-data";
import { gerekenDogru, gerekenFinalPuani, hedefDogru } from "@/lib/final-hedef";

const DONEM = "2026-2027 Güz";

type Satir = { vize: string; final: string };

const sayiMi = (s: string) => s.trim() === "" || (/^\d{1,3}([.,]\d+)?$/.test(s.trim()) && Number(s.replace(",", ".")) <= 100);
const sayi = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(",", ".")));

export function NotListesi({ dersler, notlar, userId, onKaydedildi }: {
  dersler: SchoolCourse[];
  notlar: SchoolGrade[];
  userId: string | null;
  onKaydedildi: () => void;
}) {
  const ilk = useMemo(() => Object.fromEntries(dersler.map((d) => {
    const n = notlar.find((x) => x.ders_kodu === d.kod);
    return [d.kod, { vize: n?.vize == null ? "" : String(n.vize), final: n?.final == null ? "" : String(n.final) }];
  })) as Record<string, Satir>, [dersler, notlar]);
  const [satirlar, setSatirlar] = useState<Record<string, Satir>>(ilk);
  const [durum, setDurum] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  useEffect(() => setSatirlar(ilk), [ilk]);

  if (!dersler.length) return null;
  const degisen = dersler.filter((d) => satirlar[d.kod] && (satirlar[d.kod].vize !== ilk[d.kod]?.vize || satirlar[d.kod].final !== ilk[d.kod]?.final));
  const hatali = dersler.filter((d) => satirlar[d.kod] && (!sayiMi(satirlar[d.kod].vize) || !sayiMi(satirlar[d.kod].final)));

  const kaydet = async () => {
    if (!userId || !degisen.length || hatali.length) return;
    setMesgul(true);
    setDurum("Kaydediliyor…");
    try {
      for (const d of degisen) {
        const s = satirlar[d.kod];
        await saveSchoolGrade(userId, { courseCode: d.kod, term: DONEM, midterm: sayi(s.vize), final: sayi(s.final) });
      }
      setDurum(`${degisen.length} dersin notu kaydedildi. Plan yeniden kuruluyor.`);
      onKaydedildi();
    } catch (e) {
      setDurum(e instanceof Error ? e.message : "Kaydedilemedi");
    } finally {
      setMesgul(false);
    }
  };

  const alan = "rounded-lg px-2 text-[13px] min-h-10 w-full tabular-nums text-center";
  const stil = (gecerli: boolean) => ({ background: "var(--surface-raised)", border: `1px solid ${gecerli ? "var(--border-default)" : "var(--priority-high-text)"}` });

  return (
    <section className="cp-card p-4 sm:p-5" aria-labelledby="notlarim-baslik">
      <div className="flex items-center gap-2 mb-1">
        <GraduationCap size={17} style={{ color: "var(--tag-school)" }} />
        <h2 id="notlarim-baslik" className="text-[15px] font-semibold">Notlarım</h2>
      </div>
      <p className="text-[11px] mb-3" style={{ color: "var(--text-tertiary)" }}>
        Alt alta gir, en altta bir kez kaydet. Plan, notu düşük dersi öne alır. Sağda finalde geçmek için gereken en az puan ve doğru.
      </p>
      <div className="grid grid-cols-[1fr_64px_64px] sm:grid-cols-[1fr_72px_72px_150px] gap-x-2 gap-y-1.5 items-center">
        <span className="text-[10px]" style={{ color: "var(--text-tertiary)" }}>Ders</span>
        <span className="text-[10px] text-center" style={{ color: "var(--text-tertiary)" }}>Vize</span>
        <span className="text-[10px] text-center" style={{ color: "var(--text-tertiary)" }}>Final</span>
        <span className="hidden sm:block text-[10px]" style={{ color: "var(--text-tertiary)" }}>Finalde gereken</span>
        {dersler.map((d) => {
          const s = satirlar[d.kod] ?? { vize: "", final: "" };
          const vize = sayiMi(s.vize) ? sayi(s.vize) : undefined;
          const puan = gerekenFinalPuani(vize);
          const dogru = gerekenDogru(vize);
          const ozet = puan == null ? "vize girilince" : `${puan} puan · ${dogru} doğru (hedef ${hedefDogru(vize)})`;
          return (
            <div key={d.kod} className="contents">
              <label htmlFor={`vize-${d.kod}`} className="min-w-0 text-[13px] leading-tight py-1">
                <span className="block truncate">{d.ad}</span>
                <span className="sm:hidden block text-[10px]" style={{ color: "var(--text-tertiary)" }}>{ozet}</span>
              </label>
              <input
                id={`vize-${d.kod}`} inputMode="decimal" aria-label={`${d.ad} vize notu`} placeholder="—"
                value={s.vize} onChange={(e) => setSatirlar((x) => ({ ...x, [d.kod]: { ...s, vize: e.target.value } }))}
                className={alan} style={stil(sayiMi(s.vize))}
              />
              <input
                inputMode="decimal" aria-label={`${d.ad} final notu`} placeholder="—"
                value={s.final} onChange={(e) => setSatirlar((x) => ({ ...x, [d.kod]: { ...s, final: e.target.value } }))}
                className={alan} style={stil(sayiMi(s.final))}
              />
              <span className="hidden sm:block text-[11px] leading-tight" style={{ color: "var(--text-secondary)" }}>{ozet}</span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3 mt-3 flex-wrap">
        <button
          onClick={() => void kaydet()}
          disabled={!userId || mesgul || !degisen.length || hatali.length > 0}
          className="cp-btn cp-btn-primary min-h-11 disabled:opacity-40"
        >
          <Save size={14} />Kaydet{degisen.length ? ` (${degisen.length})` : ""}
        </button>
        {hatali.length > 0 && <span className="text-[11px]" role="alert" style={{ color: "var(--priority-high-text)" }}>Not 0 ile 100 arasında bir sayı olmalı.</span>}
        {durum && <span className="text-[11px]" role="status" style={{ color: "var(--text-tertiary)" }}>{durum}</span>}
      </div>
    </section>
  );
}
