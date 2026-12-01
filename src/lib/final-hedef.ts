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
