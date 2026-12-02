// Haftalık planlayıcı — saf hesap (Plan v3 Faz B; v4 26 Ekim; v5 2 Aralık).
//
// Ağ yok, saat okuma yok: "bugün" ve bütün veri parametreyle gelir. Bu
// sayede her kural teste bağlanabiliyor. Kaydetme ve takvime yazma ayrı
// dosyada (`haftalik-plan-kayit.ts`).
//
// KURALLAR (PLAN-SISTEM.md, bölüm 9 — v4 ve bölüm 10 — v5)
// 1. v5 KURALI (Bera, 2 Aralık): "her konudan belli sayıda soru gelir, 12
//    doğruya yetecek konuyu çalış" anlayışı YOK. Sınavın bütün konuları plana
//    girer; hiçbir konu "eşik yetti" diye bırakılmaz. Vize kitapçıkları
//    konulardan eşit soru çıkmadığını gösterdi.
// 2. Sırayı not belirler: her dersin hedefi = finalde gereken doğru + 1
//    (`final-hedef.ts`). Hedefi yüksek ders (vizesi düşük) önce ve daha sık gelir.
// 3. Günde 1 ya da 2 ders. Günün ana dersinden konular BÜTÜN alınır; günün
//    işi küçük kalırsa ikinci ders eklenir. Günlük yükü bütçeden çok aşan konu
//    bölünür ("devam"). Süre öğrenciye gösterilmez, yalnız dengelemek için.
// 4. Aynı ders üst üste iki gün gelmez — başka ders kalmamışsa gelir.
// 5. Günlük bütçe sabit değil: kalan iş / kalan çalışma günü (taban–tavan).
// 6. Boş gün: yük rahatsa her pazar boş, gerideyse boş gün yok.
// 7. Sınavdan önceki son `tekrarGunu` gün yeni konu yok, yalnız tekrar.
// 8. Sıkışma (eski adıyla kurtarma): son düzlükte bütün konular günlere
//    sığmıyorsa konu atılmaz. Tekrar yalnız sınavdan önceki güne iner, her
//    konuya çıkmış sorulardan başlanır ve sığmayan konular dersin sınavından
//    önceki son çalışma günlerine eklenir (hedefi yüksek ders önce).
// 9. Final ara sınav dahil BÜTÜN dönemi kapsar (ANKUZEF e-postası, 2 Aralık).
//    Finalde vize konuları da plandadır; vizeden önce bitmiş vize konusu "kısa
//    tekrar" olarak (Bera, 2 Aralık) kitap sırasındaki yerinde gelir.
//    Matematik'in Fonksiyonlar tekrarı trigonometri/logaritma/üstel odaklıdır.
//    Konu büyüklüğü sayfa + Bera'nın hızı (`final-hedef.ts` `boyutla`, çağıran uygular).
// 10. Yalnız soru dersleri (İngilizce; Bera, 2 Aralık): konu günü yok, yalnız
//    sınavdan önceki son gün çıkmış soru tekrarı.
//    Oturumlar biliniyorsa sınavdan önceki gün o günün bütün dersleri tekrar
//    edilir, ilk sınav gününün öğleden sonrası ertesi günün dersleri.
//
// Konular dersin kendi sırasıyla gelir (konu_no); başlanmış konu önce.

import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { type StudyUnit, type UnitProgress } from "./study-plan";
import { ADIMLAR, ilerlemeKatsayisi } from "./ilerleme";
import { kapsamda, KISA_TEKRAR_ORANI, ON_TEKRARLAR, onTekrarBitti, VARSAYILAN_HEDEF, YALNIZ_SORU_DERSLER } from "./final-hedef";

/** Sınava bu kadar gün kala son düzlük planı kurulur. */
export const SON_DUZLUK_GUNU = 14;

/** Sıkışmada zinciri kopmasın diye bir günde üç konuya kadar ilerleyen dersler (Matematik). */
const ZINCIRLI_DERSLER = new Set(["AAUF1105", "AYBS1201"]);

/** Günlük iç bütçe sınırları (dakika). Öğrenciye gösterilmez. */
const TABAN_DK = 45;
const TAVAN_DK = 150;
/** Kalan iş günde bundan azını istiyorsa pazarlar boş bırakılır. */
const RAHAT_DK = 90;
/** Sıkışmada yalnız sınavdan önceki gün tekrar. */
export const KURTARMA_TEKRAR_GUNU = 1;
/** Günün ana dersinden en fazla bu kadar konu; kalan yer ikinci derse. */
const GUNLUK_KONU = 2;

export interface PlanGirdisi {
  units: StudyUnit[];
  ilerleme: Map<string, UnitProgress>;
  /** En yakın sınavın ilk günü (YYYY-MM-DD). */
  sinavTarihi: string;
  dilim: "vize" | "final";
  /** Planın ilk günü — çoğunlukla bugün ya da gelecek pazartesi. */
  baslangic: string;
  /** Planın son günü. */
  bitis: string;
  /** Ders → hedef doğru (v5, nottan). Yoksa her ders `VARSAYILAN_HEDEF`. */
  hedefler?: Map<string, number>;
  /**
   * Tarih → gün kısıtı (v5, beyin sohbeti): "bos" o gün çalışma yok, "hafif"
   * tek ders ve yarım iş. Konu atılmaz; iş öbür günlere dağılır. Sınav ve
   * tekrar günlerine uygulanmaz.
   */
  kisitlar?: Map<string, "bos" | "hafif">;
  /** Günlük bütçeyi sabitlemek için (test). Yoksa kalan işe göre hesaplanır. */
  gunlukDakika?: number;
  /** Konu → süre çarpanı (Faz G'de Gemini tahmini). Yoksa 1. */
  zorluk?: Map<string, number>;
  /** Sınavdan önceki kaç gün yalnız tekrar. */
  tekrarGunu?: number;
  /** Sınav kaç gün sürüyor (Cmt+Paz = 2). */
  sinavGunSayisi?: number;
  /** Boş gün kararı: "otomatik" (varsayılan) ya da hiç. */
  bosGun?: "otomatik" | "yok";
  /**
   * Ders → sınav anı (Faz H, oturum dağılımı ilan edilince). Varsa tekrar
   * günlerinde aynı oturumdaki dersler aynı güne konur ve sınavı en erken
   * olan oturum en son (sınava en yakın) tekrar edilir.
   */
  oturumlar?: Map<string, { tarih: string; oturum: number }>;
}

export interface PlanParcasi {
  unit_id: string;
  baslik: string;
  dakika: number;
  /** Konu daha önceki bir güne başlanmış. */
  devam: boolean;
  /** Bu parça konuyu bitiriyor. */
  bitiyor: boolean;
  /** Sıkışma: konuya çıkmış sorulardan başlanır. */
  kurtarma?: boolean;
  /** v5 ön tekrar: vize konusunun kısa tekrarı (`unit_id` vize konusu). */
  on_tekrar?: boolean;
}

export interface PlanDersi {
  ders_kodu: string;
  tur: "konu" | "tekrar";
  dakika: number;
  parcalar: PlanParcasi[];
}

/** "bos": sınavdan önce dinlenme günü, sınavdan sonra planı olmayan gün. */
export type GunTuru = "calisma" | "tekrar" | "sinav" | "bos";

export interface PlanGunu {
  tarih: string;
  tur: GunTuru;
  dersler: PlanDersi[];
}

export interface HaftalikPlan {
  gunler: PlanGunu[];
  /** "son-duzluk": sınava ≤ 14 gün. "kurtarma": bütün konular günlere sığmıyor (sıkışma). */
  mod: "normal" | "son-duzluk" | "kurtarma";
  /** v5: konu seçilmez; her zaman null. Eski kayıtlarla uyum için duruyor. */
  hedef_soru: null;
  /** v5: konu bırakılmaz; her zaman boş. */
  birakilan: string[];
  /** Pazarlar boş bırakıldı mı. */
  bos_gun: boolean;
  /** Sınava kadar (tekrar günleri hariç) çalışma günü. */
  calisma_gunu: number;
  /** İç hesaplar — öğrenciye gösterilmez. */
  sinava_kadar_kapasite_dk: number;
  tamami_icin_gereken_dk: number;
  uyarilar: string[];
}

interface Kuyruk {
  unit: StudyUnit;
  kalan: number;
  baslangic: number;
  /** Konuya başlanmış (en az bir adım işaretli). */
  basladi: boolean;
  onTekrar?: boolean;
}

interface DersHali {
  ders_kodu: string;
  kuyruk: Kuyruk[];
  toplamKalan: number;
  /** Planlama başındaki kalan iş — ilerleme oranı buna göre ölçülür. */
  ilkToplam: number;
}

const tarihStr = (d: Date) => format(d, "yyyy-MM-dd");

/** Bundan kısa konu parçası ayrı bir güne bırakılmaz. */
const KIRINTI = 15;

/**
 * Her dersin konu kuyruğu: başlanmış konu önce, sonra kitap sırası. Kısa
 * tekrarlar (finalde, bitmiş vize konuları) kitap sırasındaki yerlerinde.
 */
function dersHalleri(
  units: StudyUnit[], ilerleme: Map<string, UnitProgress>,
  { zorluk, onTekrarlar = [] }: { zorluk?: Map<string, number>; onTekrarlar?: Kuyruk[] } = {},
): DersHali[] {
  const kuyruklar = new Map<string, Kuyruk[]>();
  const sirali = [...units]
    .filter((u) => u.tip === "konu")
    .sort((a, b) => a.ders_kodu.localeCompare(b.ders_kodu) || (a.konu_no ?? 0) - (b.konu_no ?? 0));
  const konular = new Map<string, Kuyruk[]>();
  for (const q of onTekrarlar) konular.set(q.unit.ders_kodu, [...(konular.get(q.unit.ders_kodu) ?? []), q]);
  for (const u of sirali) {
    const kayit = ilerleme.get(u.id);
    const k = ilerlemeKatsayisi(kayit, kayit?.mevcut ?? ADIMLAR);
    if (k >= 1) continue;
    const kalan = Math.round(u.tahmini_dakika * (1 - k) * (zorluk?.get(u.id) ?? 1));
    if (kalan <= 0) continue;
    konular.set(u.ders_kodu, [...(konular.get(u.ders_kodu) ?? []), { unit: u, kalan, baslangic: kalan, basladi: k > 0 }]);
  }
  for (const [kod, l] of Array.from(konular.entries())) {
    l.sort((a, b) => Number(b.basladi) - Number(a.basladi) || (a.unit.konu_no ?? 0) - (b.unit.konu_no ?? 0));
    kuyruklar.set(kod, [...(kuyruklar.get(kod) ?? []), ...l]);
  }
  return Array.from(kuyruklar.entries()).map(([ders_kodu, kuyruk]) => {
    const toplamKalan = kuyruk.reduce((n, q) => n + q.kalan, 0);
    return { ders_kodu, kuyruk, toplamKalan, ilkToplam: toplamKalan };
  });
}

/**
 * Finalde kısa tekrarlar: vizeden önce bitmiş (ve tekrarı henüz yapılmamış)
 * her vize konusu. Bitmemiş vize konusu tam konu olarak zaten kuyrukta.
 * Matematik Fonksiyonlar ve İktisat konularının özel başlığı `ON_TEKRARLAR`'da.
 */
function kisaTekrarKuyrugu(units: StudyUnit[], ilerleme: Map<string, UnitProgress>): Kuyruk[] {
  const l: Kuyruk[] = [];
  for (const u of units) {
    if (u.tip !== "konu" || u.dilim !== "vize") continue;
    const kayit = ilerleme.get(u.id);
    if (ilerlemeKatsayisi(kayit, kayit?.mevcut ?? ADIMLAR) < 1) continue;
    if (onTekrarBitti(kayit as { adimlar?: Record<string, string | null> | null } | undefined)) continue;
    const ozel = ON_TEKRARLAR.find((o) => o.unit_id === u.id);
    const dakika = Math.max(10, ozel?.dakika ?? Math.round(u.tahmini_dakika * KISA_TEKRAR_ORANI));
    const baslik = ozel?.baslik ?? `Kısa tekrar: ${u.baslik.replace(/^\s*\d+\s*[-.]\s*/, "")}`;
    l.push({ unit: { ...u, baslik }, kalan: dakika, baslangic: dakika, basladi: false, onTekrar: true });
  }
  return l;
}

/**
 * Bir dersin kuyruğundan bütçe kadar konu alır. Konular bütün alınır; ilk
 * konu bütçeyi çok aşıyorsa bölünür. İkinci ve sonraki konular ancak bütçeye
 * (küçük bir payla) sığarsa eklenir.
 */
function konuAl(ders: DersHali, butce: number, bolunebilir = true, enFazla = GUNLUK_KONU): PlanParcasi[] {
  const parcalar: PlanParcasi[] = [];
  let kalanButce = butce;
  const pay = Math.max(15, Math.round(butce * 0.25));
  while (ders.kuyruk.length) {
    const q = ders.kuyruk[0];
    const ilk = parcalar.length === 0;
    let alinan: number;
    if (q.kalan <= kalanButce + (ilk ? pay : 10)) {
      alinan = q.kalan;
    } else if (ilk && bolunebilir) {
      // Konu tek güne sığmıyor: bütçe kadarını al, ucunda kırıntı bırakma.
      alinan = Math.min(q.kalan, Math.max(KIRINTI, kalanButce));
      if (q.kalan - alinan < KIRINTI) alinan = q.kalan;
    } else {
      break;
    }
    parcalar.push(parcaYap(q, alinan));
    q.kalan -= alinan;
    kalanButce -= alinan;
    ders.toplamKalan -= alinan;
    if (q.kalan <= 0) ders.kuyruk.shift();
    if (kalanButce < KIRINTI || parcalar.length >= enFazla) break;
  }
  return parcalar;
}

function parcaYap(q: Kuyruk, alinan: number): PlanParcasi {
  const p: PlanParcasi = { unit_id: q.unit.id, baslik: q.unit.baslik, dakika: alinan, devam: q.kalan < q.baslangic, bitiyor: alinan === q.kalan };
  if (q.onTekrar) p.on_tekrar = true;
  return p;
}

/**
 * Sıradaki ders (v5): "hedefine oranla en az ilerlemiş ders önce". İlerleme
 * dersin hedefine bölünür; hedefi yüksek ders (vizesi düşük) aynı ilerlemede
 * daha geride sayılır, bu yüzden önce ve daha sık gelir. Dokuz dersin hepsi
 * yine döner. Dün çalışılan ders sona kalır.
 */
function dersSirasi(dersler: DersHali[], dun: Set<string>, haric: Set<string>, hedefler: Map<string, number>): DersHali[] {
  const aday = dersler.filter((d) => d.toplamKalan > 0 && !haric.has(d.ders_kodu));
  const agirlik = (d: DersHali) => (hedefler.get(d.ders_kodu) ?? VARSAYILAN_HEDEF) / VARSAYILAN_HEDEF;
  const oran = (d: DersHali) => (1 - d.toplamKalan / Math.max(1, d.ilkToplam)) / agirlik(d);
  const sirala = (liste: DersHali[]) => [...liste].sort((a, b) =>
    oran(a) - oran(b)
    || agirlik(b) - agirlik(a)
    || b.toplamKalan - a.toplamKalan
    || a.ders_kodu.localeCompare(b.ders_kodu));
  const taze = sirala(aday.filter((d) => !dun.has(d.ders_kodu)));
  const tekrar = sirala(aday.filter((d) => dun.has(d.ders_kodu)));
  return [...taze, ...tekrar];
}

/**
 * Tekrar sırası (v5): bitmemiş konusu oranca çok olan ders önce, eşitse
 * hedefi yüksek ders. Oturumlar biliniyorsa (Faz H) tekrar günlerine sığan
 * dersler sınav anına göre dizilir: en geç sınav ilk tekrar gününe, en erken
 * sınav son güne; aynı oturum yan yana, yani aynı gün.
 */
export function tekrarSirasi(
  units: StudyUnit[], ilerleme: Map<string, UnitProgress>,
  oturumlar?: Map<string, { tarih: string; oturum: number }>, sigan = Infinity,
  hedefler: Map<string, number> = new Map(),
): string[] {
  const oranlar = new Map<string, { biten: number; toplam: number }>();
  for (const u of units) {
    if (u.tip !== "konu") continue;
    const o = oranlar.get(u.ders_kodu) ?? { biten: 0, toplam: 0 };
    const kayit = ilerleme.get(u.id);
    o.biten += ilerlemeKatsayisi(kayit, kayit?.mevcut ?? ADIMLAR);
    o.toplam += 1;
    oranlar.set(u.ders_kodu, o);
  }
  const hedef = (k: string) => hedefler.get(k) ?? VARSAYILAN_HEDEF;
  const dersler = Array.from(oranlar.entries())
    .sort(([a, x], [b, y]) => x.biten / x.toplam - y.biten / y.toplam || hedef(b) - hedef(a) || a.localeCompare(b))
    .map(([k]) => k);
  if (!oturumlar?.size) return dersler;
  const an = (kod: string) => {
    const o = oturumlar.get(kod);
    return o ? `${o.tarih}#${String(o.oturum).padStart(2, "0")}` : "";
  };
  const secilen = dersler.slice(0, sigan);
  const disarda = dersler.slice(sigan);
  // Oturumu bilinmeyen ders en başa (sınavı en uzak sayılır); stabil sıralama kapsanmayı korur.
  return [...secilen].sort((a, b) => (an(b) || "~").localeCompare(an(a) || "~")).concat(disarda);
}

/** Tekrar günleri: sıradaki dersler, her gün farklı grup. */
function tekrarDersleri(units: StudyUnit[], sira: number, adet: number, kodlar: string[]): PlanDersi[] {
  if (!kodlar.length) return [];
  const secilen: PlanDersi[] = [];
  for (let i = 0; i < adet && i < kodlar.length; i++) {
    const kod = kodlar[(sira * adet + i) % kodlar.length];
    if (secilen.some((s) => s.ders_kodu === kod)) continue;
    const konular = units
      .filter((u) => u.tip === "konu" && u.ders_kodu === kod)
      .sort((a, b) => (a.konu_no ?? 0) - (b.konu_no ?? 0))
      .map((u) => ({ unit_id: u.id, baslik: u.baslik, dakika: 0, devam: false, bitiyor: false }));
    secilen.push({ ders_kodu: kod, tur: "tekrar", dakika: 0, parcalar: konular });
  }
  return secilen;
}

const sinirla = (dk: number) => Math.min(TAVAN_DK, Math.max(TABAN_DK, Math.round(dk)));

export function haftalikPlanKur(g: PlanGirdisi): HaftalikPlan {
  let tekrarGunu = g.tekrarGunu ?? 4;
  const sinavGunSayisi = g.sinavGunSayisi ?? 2;
  const hedefler = g.hedefler ?? new Map<string, number>();

  // Final ara sınav dahil bütün dönemi kapsar (ANKUZEF, 2 Aralık).
  const units = g.units.filter((u) => kapsamda(u, g.dilim));
  const sinav = parseISO(g.sinavTarihi);
  const ilk = parseISO(g.baslangic);
  const son = parseISO(g.bitis);
  const sinavaKalan = differenceInCalendarDays(sinav, ilk);
  const sonDuzluk = sinavaKalan <= SON_DUZLUK_GUNU;

  // Sınava kadarki çalışma günleri (tekrar günleri hariç).
  const calismaGunleri = (tekrar: number) => {
    const l: Date[] = [];
    for (let d = ilk; differenceInCalendarDays(sinav, d) > tekrar; d = addDays(d, 1)) l.push(d);
    return l;
  };
  let W = calismaGunleri(tekrarGunu).length;

  // v5: sınavın bütün konuları (finalde bitmiş vize konuları kısa tekrar). Konu seçilmez.
  const konuUnits = units.filter((u) => !YALNIZ_SORU_DERSLER.has(u.ders_kodu));
  const onTekrarlar = g.dilim === "final" ? kisaTekrarKuyrugu(konuUnits, g.ilerleme) : [];
  const dersler = dersHalleri(konuUnits, g.ilerleme, { zorluk: g.zorluk, onTekrarlar });
  const tamamiIcin = dersler.reduce((n, d) => n + d.toplamKalan, 0);
  // Sıkışma: son düzlükte bütün iş günlere sığmıyor (tekrar günü dışarıdan sabitlenmediyse).
  const kurtarma = sonDuzluk && g.tekrarGunu == null && tamamiIcin > 0 && (W <= 0 || tamamiIcin / W > TAVAN_DK * 0.8);
  if (kurtarma) {
    tekrarGunu = KURTARMA_TEKRAR_GUNU;
    W = calismaGunleri(tekrarGunu).length;
  }
  const kisit = (d: Date) => g.kisitlar?.get(tarihStr(d));
  const pazarlar = calismaGunleri(tekrarGunu).filter((d) => d.getDay() === 0 && !kisit(d)).length;
  // Kısıtlı günler kapasiteden düşer: boş gün tam, hafif gün yarım.
  const kisitKaybi = calismaGunleri(tekrarGunu).reduce((n, d) => n + (kisit(d) === "bos" ? 1 : kisit(d) === "hafif" ? 0.5 : 0), 0);
  /** Ders listesi tekrar satırı olarak. */
  const tekrarSatirlari = (kodlar: string[]) => tekrarDersleri(units, 0, kodlar.length, kodlar);
  /** Oturumu o gün olan dersler, oturum sırasıyla. */
  const oturumDersleri = (tarih: string) => Array.from(g.oturumlar?.entries() ?? [])
    .filter(([kod, o]) => o.tarih === tarih && units.some((u) => u.ders_kodu === kod))
    .sort((a, b) => a[1].oturum - b[1].oturum || a[0].localeCompare(b[0]))
    .map(([kod]) => kod);
  const kalanIs = tamamiIcin;

  // Boş gün: pazarlar çıkınca da yük rahatsa pazarlar boş.
  const bosGun = (g.bosGun ?? "otomatik") === "otomatik" && W - pazarlar - kisitKaybi > 0
    && kalanIs / (W - pazarlar - kisitKaybi) <= RAHAT_DK;
  const etkinGun = Math.max(1, W - kisitKaybi - (bosGun ? pazarlar : 0));
  // Konular bütün alındığı için günler bütçeyi tam dolduramıyor: %15 pay.
  const butce = g.gunlukDakika ?? sinirla((kalanIs / etkinGun) * 1.15);

  const dersSayisi = new Set(units.filter((u) => u.tip === "konu").map((u) => u.ders_kodu)).size;
  const tekrarAdedi = Math.min(3, Math.max(2, Math.ceil(dersSayisi / Math.max(1, tekrarGunu))));

  const gunler: PlanGunu[] = [];
  let dun = new Set<string>();
  let bitenTekrar = 0;
  const yalnizSoru = (k: string) => YALNIZ_SORU_DERSLER.has(k);
  const genelSira = tekrarSirasi(units, g.ilerleme, undefined, Infinity, hedefler).filter((k) => !yalnizSoru(k));
  const sinavTekrari = tekrarSirasi(units, g.ilerleme, g.oturumlar, tekrarGunu * tekrarAdedi, hedefler).filter((k) => !yalnizSoru(k));
  /** Yalnız soru dersleri sınavdan önceki son gün eklenir. */
  const sonGunSorulari = Array.from(new Set(units.map((u) => u.ders_kodu))).filter(yalnizSoru).sort();
  for (let d = ilk; d <= son; d = addDays(d, 1)) {
    const tarih = tarihStr(d);
    const sinavaGun = differenceInCalendarDays(sinav, d);
    if (sinavaGun <= 0 && sinavaGun > -sinavGunSayisi) {
      // Sıkışma: ilk sınav günü öğleden sonra ertesi günün dersleri.
      const yarin = kurtarma && sinavaGun > 1 - sinavGunSayisi ? oturumDersleri(tarihStr(addDays(d, 1))) : [];
      gunler.push({ tarih, tur: "sinav", dersler: tekrarSatirlari(yarin) });
      dun = new Set();
      continue;
    }
    if (sinavaGun <= 0) {
      // Sınav geçti; bu dilimin planı yok (sonraki dilim ayrı kurulur).
      gunler.push({ tarih, tur: "bos", dersler: [] });
      continue;
    }
    const sinavGunuDersleri = kurtarma && sinavaGun === 1 ? oturumDersleri(g.sinavTarihi) : [];
    if (sinavGunuDersleri.length) {
      // Sıkışma, oturumlar biliniyor: sınavdan önceki gün o sabahın bütün dersleri (yalnız soru dersleri dahil).
      gunler.push({ tarih, tur: "tekrar", dersler: tekrarSatirlari(Array.from(new Set([...sinavGunuDersleri, ...sonGunSorulari]))) });
      dun = new Set();
      continue;
    }
    if (sinavaGun <= tekrarGunu) {
      // Gün sırası sınava uzaklıktan: hafta ortasında yeniden planlansa da aynı gün aynı dersler.
      const satirlar = tekrarDersleri(units, tekrarGunu - sinavaGun, tekrarAdedi, sinavTekrari);
      if (sinavaGun === 1) satirlar.push(...tekrarSatirlari(sonGunSorulari));
      gunler.push({ tarih, tur: "tekrar", dersler: satirlar });
      dun = new Set();
      continue;
    }
    if (kisit(d) === "bos" || (bosGun && d.getDay() === 0)) {
      gunler.push({ tarih, tur: "bos", dersler: [] });
      dun = new Set();
      continue;
    }
    const hafif = kisit(d) === "hafif";
    const ana = dersSirasi(dersler, dun, new Set(), hedefler)[0];
    if (!ana) {
      // Bütün konular bitti: kalan günler tekrar.
      gunler.push({ tarih, tur: "tekrar", dersler: tekrarDersleri(units, bitenTekrar++, 2, genelSira) });
      dun = new Set();
      continue;
    }
    const gunDersleri: PlanDersi[] = [];
    const ekle = (ders: DersHali, parcalar: PlanParcasi[]) =>
      gunDersleri.push({ ders_kodu: ders.ders_kodu, tur: "konu", dakika: parcalar.reduce((n, p) => n + p.dakika, 0), parcalar });
    // Sıkışmada zincirli derste (Matematik) konu zinciri kopmasın: o gün üç konuya kadar.
    const zincir = kurtarma && ZINCIRLI_DERSLER.has(ana.ders_kodu);
    ekle(ana, hafif ? konuAl(ana, Math.round(butce * 0.5), true, 1) : zincir ? konuAl(ana, Math.round(butce * 1.25), true, 3) : konuAl(ana, butce));
    // Hafif gün tek ders.
    let kalan = hafif ? 0 : butce - gunDersleri[0].dakika;
    // Günün işi küçük kaldıysa ikinci ders: ilk konusu kalan yere bütün
    // sığan, sırası en önde olan ders. Yarım konu ikinci derse bölünmez.
    if (kalan >= 20) {
      for (const ikinci of dersSirasi(dersler, dun, new Set([ana.ders_kodu]), hedefler)) {
        const p = konuAl(ikinci, kalan, false, GUNLUK_KONU);
        if (!p.length) continue;
        ekle(ikinci, p);
        kalan -= gunDersleri[gunDersleri.length - 1].dakika;
        break;
      }
    }
    if (kurtarma) for (const gd of gunDersleri) for (const p of gd.parcalar) p.kurtarma = true;
    gunler.push({ tarih, tur: "calisma", dersler: gunDersleri });
    dun = new Set(gunDersleri.map((s) => s.ders_kodu));
  }

  // Sıkışma: sığmayan konular atılmaz. Her ders, sınavından önceki çalışma
  // günlerine sondan başa birer konu eklenerek dağıtılır; hedefi yüksek ders önce.
  let eklenen = 0;
  const sigmayanVar = dersler.some((d) => d.kuyruk.length);
  if (sigmayanVar && differenceInCalendarDays(sinav, son) <= tekrarGunu) {
    const sinavi = (kod: string) => g.oturumlar?.get(kod)?.tarih ?? g.sinavTarihi;
    const hedef = (k: string) => hedefler.get(k) ?? VARSAYILAN_HEDEF;
    const eksikler = dersler.filter((d) => d.kuyruk.length)
      .sort((a, b) => hedef(b.ders_kodu) - hedef(a.ders_kodu) || a.ders_kodu.localeCompare(b.ders_kodu));
    for (const d of eksikler) {
      const tarih = sinavi(d.ders_kodu);
      const adaylar = gunler.filter((x) => x.tarih < tarih && x.tur === "calisma").reverse();
      // Çalışma günü kalmadıysa sınav öncesi tekrar günü ya da (ikinci sınav gününün dersi) ilk sınav günü.
      if (!adaylar.length) {
        const yedek = tarih > g.sinavTarihi
          ? gunler.find((x) => x.tur === "sinav" && x.tarih < tarih)
          : [...gunler].reverse().find((x) => x.tarih < tarih && x.tur === "tekrar");
        if (yedek) adaylar.push(yedek);
      }
      if (!adaylar.length) continue;
      let i = 0;
      while (d.kuyruk.length) {
        const q = d.kuyruk.shift()!;
        const hedefGun = adaylar[i++ % adaylar.length];
        const parca = { ...parcaYap(q, q.kalan), kurtarma: true };
        d.toplamKalan -= q.kalan;
        eklenen += 1;
        const mevcut = hedefGun.dersler.find((x) => x.ders_kodu === d.ders_kodu && x.tur === "konu");
        if (mevcut) {
          mevcut.parcalar.push(parca);
          mevcut.dakika += parca.dakika;
        } else {
          // Yeni konu satırı tekrar satırlarından önce: önce yeni konu, sonra tekrar.
          const satir: PlanDersi = { ders_kodu: d.ders_kodu, tur: "konu", dakika: parca.dakika, parcalar: [parca] };
          const yer = hedefGun.dersler.findIndex((x) => x.tur === "tekrar");
          if (yer === -1) hedefGun.dersler.push(satir);
          else hedefGun.dersler.splice(yer, 0, satir);
        }
      }
    }
  }

  const uyarilar: string[] = [];
  const kapasite = etkinGun * TAVAN_DK;
  if (kurtarma) {
    uyarilar.push("Kalan günlere bütün konular rahat sığmıyor. Hiçbir konuyu bırakmadım: tekrarı sınavdan önceki tek güne indirdim, her konuda önce çıkmış sorular. Notu düşük dersler önde.");
  }
  if (eklenen) {
    uyarilar.push(`Günlere sığmayan ${eklenen} konuyu derslerin sınavından önceki son çalışma günlerine ekledim; o günler daha dolu.`);
  } else if (!sonDuzluk && tamamiIcin > kapasite) {
    uyarilar.push("Bu tempoyla bütün konular sığmayabilir; sınava yaklaştıkça günler daha dolu olacak.");
  }

  return {
    gunler,
    mod: kurtarma ? "kurtarma" : sonDuzluk ? "son-duzluk" : "normal",
    hedef_soru: null,
    birakilan: [],
    bos_gun: bosGun,
    calisma_gunu: W,
    sinava_kadar_kapasite_dk: kapasite,
    tamami_icin_gereken_dk: tamamiIcin,
    uyarilar,
  };
}

/**
 * Hangi hafta planlanmalı.
 *
 * Pazar 21:00'den sonra gelecek hafta (pazartesi-pazar) planlanır; öncesinde
 * bu haftanın bugünden pazara kalan günleri. Haftanın anahtarı pazartesidir.
 */
export function hedefHafta(simdi: Date): { hafta: string; baslangic: string; bitis: string } {
  const gun = simdi.getDay(); // 0 pazar
  const pazartesiyeGeri = gun === 0 ? 6 : gun - 1;
  const buPazartesi = addDays(new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate()), -pazartesiyeGeri);
  const pazarAksami = gun === 0 && simdi.getHours() >= 21;
  if (pazarAksami) {
    const gelecek = addDays(buPazartesi, 7);
    return { hafta: tarihStr(gelecek), baslangic: tarihStr(gelecek), bitis: tarihStr(addDays(gelecek, 6)) };
  }
  return { hafta: tarihStr(buPazartesi), baslangic: tarihStr(simdi), bitis: tarihStr(addDays(buPazartesi, 6)) };
}

/**
 * Planlanacak aralık (v4). Sınava 14 gün ya da daha az kaldıysa son düzlük:
 * aralık sınavın son gününe kadar uzar, sınava kadarki her gün bir kerede
 * kurulur. Değilse `hedefHafta`.
 */
export function hedefAralik(simdi: Date, sinavTarihi: string | null, sinavGunSayisi = 2): { hafta: string; baslangic: string; bitis: string; sonDuzluk: boolean } {
  const h = hedefHafta(simdi);
  if (!sinavTarihi || sinavTarihi < h.baslangic) return { ...h, sonDuzluk: false };
  if (differenceInCalendarDays(parseISO(sinavTarihi), parseISO(h.baslangic)) > SON_DUZLUK_GUNU) return { ...h, sonDuzluk: false };
  const sinavSonu = tarihStr(addDays(parseISO(sinavTarihi), sinavGunSayisi - 1));
  return { ...h, bitis: sinavSonu > h.bitis ? sinavSonu : h.bitis, sonDuzluk: true };
}

/** Bir günün haftası (pazartesi). Son düzlükte satırlar birden çok haftaya yayılır. */
export function haftaAnahtari(tarih: string): string {
  const d = parseISO(tarih);
  return tarihStr(addDays(d, -(d.getDay() === 0 ? 6 : d.getDay() - 1)));
}

/**
 * Planlayıcının kuralları değişince (v4: 26 Ekim, saat ve "her gün 2 ders"
 * kalktı; 6 Kasım: kurtarma modu; 9 Kasım: ana dersler önce; 10 Kasım: İnkılap ve Türk Dili yalnız tekrarda; 11 Kasım: Oku ya da İzle konuyu bitirir, sığmayan ana ders konuları son güne) bu andan önce kurulan planlar bir kez kendiliğinden yeniden kurulur.
 *
 * Gönderim anına yakın bir an ver, ileri bir an verme: o ana kadar plan her
 * açılışta yeniden kurulur ve gün içinde işaretlenen ilerleme bugünün konularını
 * kaydırır (11 Kasım'da 15 saat ileri verilmişti). 2 Aralık: v5 — bütün konular, sıra nottan, ön tekrar. 2 Aralık (öğleden sonra): final bütün dönem, sayfa+hız, İngilizce yalnız son gün.
 */
export const PLAN_SURUM_ANI = "2026-12-02T14:58:00Z";

export type YenidenKurNedeni = "yeni-hafta" | "son-duzluk" | "gunluk" | "geri-donus";

/** Uzun ara: plan bu kadar gün önce kurulduysa ve o günden beri hiç işaret yoksa. */
export const GERI_DONUS_GUNU = 3;

/**
 * Plan yeniden kurulmalı mı (saf).
 * - Hedef haftanın planı yok → yeni hafta.
 * - Son düzlük başladı ama plan sınava kadar uzanmıyor → son düzlük.
 * - Son düzlükte plan bugün kurulmadıysa → günlük tazeleme (ilerlemeye göre).
 * - Normalde plan 3+ gün önce kurulmuş ve o günden beri hiç işaret yoksa →
 *   geri dönüş: kalan iş kalan günlere sessizce yeniden dağıtılır.
 */
export function yenidenKurulmali(o: {
  bugun: string;
  sonDuzluk: boolean;
  haftaVar: boolean;
  /** Son düzlükte: sınav gününe plan satırı var mı. */
  sinavaUzaniyor: boolean;
  /** Bugünden sonraki plan satırlarının en yeni kurulma anı (ISO). */
  sonKurulum: string | null;
  /** En son işaretlenen adımın anı (ISO). */
  sonIlerleme: string | null;
  /** Bundan önce kurulan plan eski kurallarla kurulmuş sayılır, bir kez yenilenir. */
  surumAni?: string;
}): YenidenKurNedeni | null {
  if (!o.haftaVar) return o.sonDuzluk ? "son-duzluk" : "yeni-hafta";
  if (o.sonDuzluk && !o.sinavaUzaniyor) return "son-duzluk";
  if (!o.sonKurulum) return o.sonDuzluk ? "son-duzluk" : "yeni-hafta";
  if (o.surumAni && Date.parse(o.sonKurulum) < Date.parse(o.surumAni)) return o.sonDuzluk ? "son-duzluk" : "yeni-hafta";
  const kurulumGunu = tarihStr(parseISO(o.sonKurulum));
  if (o.sonDuzluk) return kurulumGunu < o.bugun ? "gunluk" : null;
  const gecen = differenceInCalendarDays(parseISO(o.bugun), parseISO(kurulumGunu));
  if (gecen >= GERI_DONUS_GUNU && (!o.sonIlerleme || o.sonIlerleme < o.sonKurulum)) return "geri-donus";
  return null;
}

