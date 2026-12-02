// Plan v5 (2 Aralık 2026, YBS PLAN-SISTEM.md bölüm 10) — saf hesap.
//
// KURAL (Bera): "Her konudan belli sayıda soru gelir, 12 doğruya yetecek kadar
// konu çalış" anlayışı yok. Vize kitapçıkları konulardan eşit soru çıkmadığını
// gösterdi. Sınavın bütün konuları plana girer; buradaki hedef konu SEÇMEZ,
// yalnız gösterilir ve derslerin sırasını belirler (vizesi düşük ders önce).
//
// YBS motorundaki `src/lib/final-hedef.js` dosyasının ikizi.

/** Vize %40, final %60; finalden en az 50, ders notu en az 60. */
const VIZE_AGIRLIK = 0.4;
const FINAL_AGIRLIK = 0.6;
const FINAL_ASGARI = 50;
const BASARI_ASGARI = 60;
/** 20 soru, her doğru 5 puan; yanlış götürmüyor (vize kitapçıklarıyla doğrulandı). */
export const SORU_PUANI = 5;
export const SORU_SAYISI = 20;
/** Bera, 1 Aralık: "tam geçeceğim kadar değil, biraz fazla". */
export const GUVENLIK_PAYI = 1;
/** Notu girilmemiş ders: 60 puan (12 doğru) + pay. */
export const VARSAYILAN_HEDEF = 60 / SORU_PUANI + GUVENLIK_PAYI;

/** Finalden alınması gereken en düşük puan. Vize yoksa null. */
export function gerekenFinalPuani(vize: number | null | undefined): number | null {
  if (vize == null || !Number.isFinite(vize)) return null;
  return Math.max(FINAL_ASGARI, Math.ceil((BASARI_ASGARI - VIZE_AGIRLIK * vize) / FINAL_AGIRLIK));
}

/** Geçmek için finalde gereken en az doğru. */
export function gerekenDogru(vize: number | null | undefined): number | null {
  const puan = gerekenFinalPuani(vize);
  return puan == null ? null : Math.min(SORU_SAYISI, Math.ceil(puan / SORU_PUANI));
}

/** Planın hedefi: gereken doğru + güvenlik payı (en çok 20). */
export function hedefDogru(vize: number | null | undefined): number {
  const g = gerekenDogru(vize);
  return g == null ? VARSAYILAN_HEDEF : Math.min(SORU_SAYISI, g + GUVENLIK_PAYI);
}

/** Ders → hedef doğru. Not tablosundan. */
export function hedefHaritasi(notlar: { ders_kodu: string; vize?: number | null }[]): Map<string, number> {
  return new Map(notlar.map((n) => [n.ders_kodu, hedefDogru(n.vize)]));
}

/**
 * Ön tekrar (Bera, 2 Aralık): vizede eksik kalan, finalin üstüne kurulduğu
 * kısa kısımlar. Final planında dersin ilk konusundan önce gelir. Bitince
 * vize konusunun ilerleme kaydına `ontekrar` adımı yazılır; konunun kendi
 * dört adımına dokunulmaz.
 */
export interface OnTekrar {
  ders_kodu: string;
  /** Dayandığı vize konusu (föyü bu konunun malzemesiyle açılır). */
  unit_id: string;
  baslik: string;
  dakika: number;
}

export const ON_TEKRARLAR: OnTekrar[] = [
  { ders_kodu: "AAUF1105", unit_id: "ybs:unit:AAUF1105:k2", baslik: "Ön tekrar: trigonometri, logaritma ve üstel fonksiyonlar", dakika: 60 },
  { ders_kodu: "AAUF1101", unit_id: "ybs:unit:AAUF1101:k2", baslik: "Ön tekrar: arz, talep ve piyasa dengesi", dakika: 40 },
  { ders_kodu: "AAUF1101", unit_id: "ybs:unit:AAUF1101:k4", baslik: "Ön tekrar: esneklikler", dakika: 40 },
];

/** İlerleme kaydında ön tekrarın işaret anahtarı (dört adımın dışında). */
export const ON_TEKRAR_ADIMI = "ontekrar";

export function onTekrarBitti(kayit?: { adimlar?: Record<string, string | null | undefined> | null } | null): boolean {
  return Boolean(kayit?.adimlar?.[ON_TEKRAR_ADIMI]);
}

// ── Final kapsamı (ANKUZEF e-postası, 2 Aralık 2026) ─────────────────
// "Ara sınav dahil tüm dönem konularından sorumlusunuz." Vize dönemindeyken
// yalnız vize konuları, final döneminde bütün konular.

export function kapsamda(u: { dilim: "vize" | "final" | null }, dilim: "vize" | "final"): boolean {
  return dilim === "final" ? u.dilim === "vize" || u.dilim === "final" : u.dilim === "vize";
}

/**
 * Finalde, vizeden önce bitmiş vize konusu kısa tekrar olarak gelir (Bera, 2
 * Aralık): çıkmış sorular ve vizede yanlış yapılan sorular. Konunun normal
 * büyüklüğünün bu oranı kadar yer tutar.
 */
export const KISA_TEKRAR_ORANI = 0.3;

// ── Konu büyüklüğü: sayfa + Bera'nın hızı (v19, karar A) ────────────────
// Bera: "hangi konuya kaç saat ayrılacağını nereden biliyorsun?" Büyüklük
// artık tahmin değil, konunun okunacak metninin sayfa sayısı (YBS `npm run
// sayfa`). Dakikaya çeviren çarpan yalnız planlayıcının iç ölçüsü; öğrenciye
// saat gösterilmez. Sayfası bulunamayan konu dersin ortalamasını alır; dersin
// hiç sayfası yoksa eski tahmin kalır. Ders hız çarpanı (ybs_ders_hiz)
// beyin sohbetinde "bu ders uzun/kısa sürüyor" denince değişir.

/** İç ölçü: bir sayfa kaç plan dakikası. Yalnız günleri dengelemek için. */
export const DK_SAYFA = 3;
export const HIZ_ALT = 0.5;
export const HIZ_UST = 2;
/** Bir "uzun/kısa geldi" bildirimi çarpanı bu kadar değiştirir. */
export const HIZ_ADIMI = 1.25;

export function hizSinirla(x: number): number {
  return Math.min(HIZ_UST, Math.max(HIZ_ALT, Number(x.toFixed(3))));
}

export function boyutla<T extends { ders_kodu: string; tahmini_dakika: number; sayfa?: number | null; tip?: string }>(
  units: T[], hizlar: Map<string, number> = new Map(),
): T[] {
  const ortalama = new Map<string, number>();
  const toplam = new Map<string, { s: number; n: number }>();
  for (const u of units) {
    if (u.tip && u.tip !== "konu") continue;
    if (u.sayfa && u.sayfa > 0) {
      const t = toplam.get(u.ders_kodu) ?? { s: 0, n: 0 };
      t.s += u.sayfa; t.n += 1;
      toplam.set(u.ders_kodu, t);
    }
  }
  for (const [k, t] of Array.from(toplam.entries())) ortalama.set(k, t.s / t.n);
  return units.map((u) => {
    if (u.tip && u.tip !== "konu") return u;
    const hiz = hizlar.get(u.ders_kodu) ?? 1;
    const sayfa = u.sayfa && u.sayfa > 0 ? u.sayfa : ortalama.get(u.ders_kodu);
    const dakika = sayfa != null ? sayfa * DK_SAYFA : u.tahmini_dakika;
    return { ...u, tahmini_dakika: Math.max(10, Math.round(dakika * hiz)) };
  });
}

// ── Yalnız soru dersleri (Bera, 2 Aralık) ─────────────────────────────
// "İngilizceyi kaldır, sınava az bir gün kala çıkmış çözsem yeter." Bu
// dersler konu günü almaz; yalnız sınavdan önceki son gün, soru tekrarı
// olarak gelir. Bera'nın açık kararıyla v5 "bütün konular" kuralının istisnası.
export const YALNIZ_SORU_DERSLER = new Set(["AYDİ111"]);
