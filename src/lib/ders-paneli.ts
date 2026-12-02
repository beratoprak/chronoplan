// Ders paneli (Plan v3, Faz D; v5 2 Aralık) — saf hesaplar.
//
// v5 KURALI (Bera, 2 Aralık): "her konudan belli sayıda soru" varsayımı yok.
// Panel soru/eşik çizgisi göstermez; ilerleme konu sayısıyla, hedef dersin
// notundan (finalde gereken doğru + 1, `final-hedef.ts`) gösterilir.

import type { PlanSatiri } from "./haftalik-plan-kayit";
import { ADIMLAR, ilerlemeKatsayisi, isaretliAdimlar, type Adim } from "./ilerleme";
import { type StudyUnit, type UnitProgress } from "./study-plan";
import { gerekenDogru, hedefDogru, kapsamda } from "./final-hedef";

export interface DersOzeti {
  kod: string;
  /** Sınav dilimindeki (vize/final) konu sayısı ve biteni. */
  toplam_konu: number;
  biten_konu: number;
  /** Sınav diliminde henüz bitmemiş konu sayısı. */
  kalan_konu: number;
  kalan_dakika: number;
  /** Dilimin konularının kaçta kaçı bitti (0-100; yarım konular oranıyla). */
  yuzde: number;
  /** Finalde geçmek için gereken doğru (vize notu yoksa null). */
  gereken: number | null;
  /** Planın hedefi: gereken + 1 (not yoksa varsayılan). */
  hedef: number;
  konular: { vize: StudyUnit[]; final: StudyUnit[] };
  /** Bu haftanın planında bu dersten geçen konular. */
  buHafta: string[];
  buHaftaBiten: number;
}

/**
 * Konu "bitti" mi: Hakimim denmiş ya da çalışma adımlarının (Oku, İzle,
 * Soru) hepsi işaretli. "Bu hafta 2 konu planlı, 1'i bitti" için.
 */
export function konuBitti(kayit: UnitProgress | undefined, mevcut: Adim[] = ADIMLAR): boolean {
  if (!kayit) return false;
  if (ilerlemeKatsayisi(kayit, mevcut) >= 1) return true;
  const calisma = mevcut.filter((a) => a !== "hakim");
  const isaretli = isaretliAdimlar(kayit, mevcut);
  return calisma.length > 0 && calisma.every((a) => isaretli.includes(a));
}

/** Konular kitaptaki sırayla; numarası olmayan sona. */
export function konuSirasi(a: StudyUnit, b: StudyUnit): number {
  return (a.konu_no ?? 999) - (b.konu_no ?? 999) || a.baslik.localeCompare(b.baslik, "tr");
}

/**
 * Derslerin özeti. Sıra: konularının en azını bitirmiş ders üstte; eşitse
 * hedefi yüksek (vizesi düşük) ders. `ilerleme` kayıtlarına konunun var olan
 * adımları burada eklenir; kayıtta yoksa dört adım varsayılırdı.
 */
export function dersOzetleri(args: {
  kodlar: string[];
  units: StudyUnit[];
  ilerleme: Map<string, UnitProgress>;
  adimHaritasi: Map<string, Adim[]>;
  haftaSatirlari: PlanSatiri[];
  dilim?: "vize" | "final";
  /** Ders → vize notu. */
  vizeNotlari?: Map<string, number | null | undefined>;
}): DersOzeti[] {
  const { kodlar, units, adimHaritasi, haftaSatirlari } = args;
  const dilim = args.dilim ?? "vize";
  const ilerleme = new Map<string, UnitProgress>();
  for (const [id, k] of Array.from(args.ilerleme.entries())) ilerleme.set(id, { ...k, mevcut: adimHaritasi.get(id) ?? ADIMLAR });
  const katsayi = (u: StudyUnit) => ilerlemeKatsayisi(ilerleme.get(u.id), adimHaritasi.get(u.id) ?? ADIMLAR);

  const konular = units.filter((u) => u.tip === "konu");
  const ozetler = kodlar.map((kod): DersOzeti => {
    const dersinKonulari = konular.filter((u) => u.ders_kodu === kod).sort(konuSirasi);
    // Final ara sınav dahil bütün dönemi kapsar (ANKUZEF, 2 Aralık).
    const kapsam = dersinKonulari.filter((u) => kapsamda(u, dilim));
    const buHafta = Array.from(new Set(haftaSatirlari
      .filter((s) => s.ders_kodu === kod && s.tur === "konu")
      .flatMap((s) => s.parcalar.filter((p) => !p.on_tekrar).map((p) => p.unit_id))));
    const toplamKatsayi = kapsam.reduce((n, u) => n + katsayi(u), 0);
    const vize = args.vizeNotlari?.get(kod);
    return {
      kod,
      toplam_konu: kapsam.length,
      biten_konu: kapsam.filter((u) => katsayi(u) >= 1).length,
      kalan_konu: kapsam.filter((u) => katsayi(u) < 1).length,
      kalan_dakika: kapsam.reduce((n, u) => n + Math.round(u.tahmini_dakika * (1 - katsayi(u))), 0),
      yuzde: kapsam.length ? Math.round((toplamKatsayi / kapsam.length) * 100) : 0,
      gereken: gerekenDogru(vize),
      hedef: hedefDogru(vize),
      konular: {
        vize: dersinKonulari.filter((u) => u.dilim === "vize"),
        final: dersinKonulari.filter((u) => u.dilim !== "vize"),
      },
      buHafta,
      buHaftaBiten: buHafta.filter((id) => konuBitti(ilerleme.get(id), adimHaritasi.get(id) ?? ADIMLAR)).length,
    };
  });
  return ozetler.sort((a, b) => a.yuzde - b.yuzde || b.hedef - a.hedef || b.kalan_konu - a.kalan_konu);
}

/** "3,3 soru", "4 soru". */
export function soruSayisi(n: number): string {
  return `${n.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} soru`;
}

/** "5,9 sa" ya da "45 dk". */
export function sureYazi(dakika: number): string {
  return dakika < 60 ? `${Math.round(dakika)} dk` : `${(dakika / 60).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sa`;
}

// ── Durum tablosu (11 Kasım; v5 2 Aralık) ───────────────────────
//
// Bera: "hangi konulara çalışmadığımı bilmek benim hakkım". Sınav dilimindeki
// her konu: bitti, plana alındı, başladın ama planda yok, hiç dokunulmadı.
// v5: konulara soru değeri biçilmez; her konu eşit genişlikte gösterilir.

export type KonuHali = "bitti" | "planda" | "basladin" | "dokunulmadi";
export const KONU_HALI_SIRASI: KonuHali[] = ["bitti", "planda", "basladin", "dokunulmadi"];

export interface DurumKonusu {
  id: string;
  baslik: string;
  konu_no: number | null;
  hal: KonuHali;
  /** Plana alındıysa ilk geldiği gün. */
  planTarihi?: string;
}

export interface DersDurumu {
  kod: string;
  toplam_konu: number;
  /** Finalde geçmek için gereken doğru (vize notu yoksa null) ve planın hedefi. */
  gereken: number | null;
  hedef: number;
  konular: DurumKonusu[];
  sayac: Record<KonuHali, number>;
}

/**
 * Derslerin sınav dilimindeki konu konu durumu. `planTarihleri`: bugünden
 * sonraki plan satırlarındaki konu → ilk tarih. Konular hal sırasıyla
 * (önce bitenler), aynı halde kitap sırasıyla.
 */
export function durumTablosu(args: {
  kodlar: string[];
  units: StudyUnit[];
  ilerleme: Map<string, UnitProgress>;
  adimHaritasi: Map<string, Adim[]>;
  planTarihleri: Map<string, string>;
  dilim: "vize" | "final";
  vizeNotlari?: Map<string, number | null | undefined>;
}): DersDurumu[] {
  const { kodlar, units, adimHaritasi, planTarihleri, dilim } = args;
  const ilerleme = new Map<string, UnitProgress>();
  for (const [id, k] of Array.from(args.ilerleme.entries())) ilerleme.set(id, { ...k, mevcut: adimHaritasi.get(id) ?? ADIMLAR });
  const kapsam = units.filter((u) => u.tip === "konu" && kapsamda(u, dilim));

  return kodlar.filter((kod) => kapsam.some((u) => u.ders_kodu === kod)).map((kod) => {
    const konular = kapsam.filter((u) => u.ders_kodu === kod).map((u): DurumKonusu => {
      const kayit = ilerleme.get(u.id);
      const mevcut = adimHaritasi.get(u.id) ?? ADIMLAR;
      const hal: KonuHali = konuBitti(kayit, mevcut) ? "bitti"
        : planTarihleri.has(u.id) ? "planda"
        : ilerlemeKatsayisi(kayit, mevcut) > 0 ? "basladin"
        : "dokunulmadi";
      return { id: u.id, baslik: u.baslik, konu_no: u.konu_no, hal, planTarihi: planTarihleri.get(u.id) };
    }).sort((a, b) => KONU_HALI_SIRASI.indexOf(a.hal) - KONU_HALI_SIRASI.indexOf(b.hal) || (a.konu_no ?? 999) - (b.konu_no ?? 999));
    const sayac = { bitti: 0, planda: 0, basladin: 0, dokunulmadi: 0 } as Record<KonuHali, number>;
    for (const k of konular) sayac[k.hal]++;
    const vize = args.vizeNotlari?.get(kod);
    return { kod, toplam_konu: konular.length, gereken: gerekenDogru(vize), hedef: hedefDogru(vize), konular, sayac };
  });
}

/** Bugünden sonraki plan satırlarından konu → ilk planlandığı gün. */
export function planTarihleri(satirlar: PlanSatiri[], bugun: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const s of [...satirlar].sort((a, b) => a.tarih.localeCompare(b.tarih))) {
    if (s.tur !== "konu" || s.tarih < bugun) continue;
    for (const p of s.parcalar) if (!m.has(p.unit_id)) m.set(p.unit_id, s.tarih);
  }
  return m;
}
