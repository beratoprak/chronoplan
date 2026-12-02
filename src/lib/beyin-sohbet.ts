// Beyinle sohbet (Plan v5, 2 Aralık 2026; YBS PLAN-SISTEM.md bölüm 10) — saf hesap.
//
// Bera her pazar (ve istediği an) Epoche'de beyinle konuşur. Beyin (Gemini)
// haftayı sorar, dinler ve cevabının yanında yapılacak değişiklikleri
// yapılandırılmış olarak verir. Değişiklikleri burada KOD denetler ve sunucu
// (/api/beyin) uygular; takvimi yine planlayıcı kurar (2 Ekim kuralı).
//
// Beynin yapabildikleri (Bera, 2 Aralık: "söylediklerime göre plan değişebilsin"):
//   bitti      — "şunu bitirdim" denen konuya Oku işareti (konu bitmiş sayılır)
//   bos_gun    — "şu gün çalışamam" → o gün planda boş
//   hafif_gun  — "şu gün az vaktim var" → o gün tek ders, yarım iş
//   kisit_kaldir — önceki boş/hafif gün kararını kaldırır
//   hiz        — "bu dersin konuları uzun/kısa sürüyor" → dersin hız çarpanı
//                (v19, karar A: büyüklük sayfadan, sonra Bera'nın hızıyla)
// Yapamadıkları: konu ya da ders bırakmak, sınav tarihini değiştirmek (v5 kuralı).

import { addDays, format, parseISO } from "date-fns";
import type { Adimlar } from "./ilerleme";

export type EylemTuru = "bitti" | "bos_gun" | "hafif_gun" | "kisit_kaldir" | "hiz";

export type Eylem =
  | { tur: "bitti"; unit_id: string; baslik: string; ders_kodu: string; onceki?: Adimlar | null }
  | { tur: "bos_gun" | "hafif_gun"; tarih: string; neden?: string; onceki?: { tur: "bos" | "hafif"; neden?: string | null } | null }
  | { tur: "kisit_kaldir"; tarih: string; onceki?: { tur: "bos" | "hafif"; neden?: string | null } | null }
  | { tur: "hiz"; ders_kodu: string; ad: string; yon: "uzun" | "kisa"; onceki?: number | null; yeni?: number };

export interface SohbetMesaji {
  id: string;
  rol: "ogrenci" | "beyin";
  metin: string;
  eylemler: Eylem[];
  geri_alindi: boolean;
  olusturma: string;
}

/** Gemini'nin vereceği yanıtın şeması. */
export const BEYIN_SEMASI = {
  type: "object",
  properties: {
    cevap: { type: "string", description: "Öğrenciye sade Türkçe cevap; 'sen' diye; en fazla 6 cümle; tek bir soruyla bitebilir" },
    eylemler: {
      type: "array",
      items: {
        type: "object",
        properties: {
          tur: { type: "string", enum: ["bitti", "bos_gun", "hafif_gun", "kisit_kaldir", "hiz"] },
          unit_id: { type: "string", description: "bitti için: listedeki konu kimliği" },
          ders_kodu: { type: "string", description: "hiz için: dersin kodu (listeden)" },
          yon: { type: "string", enum: ["uzun", "kisa"], description: "hiz için: konular beklenenden uzun mu kısa mı sürüyor" },
          tarih: { type: "string", description: "gün işlemleri için YYYY-MM-DD" },
          neden: { type: "string", description: "kısa, öğrencinin söylediği" },
        },
        required: ["tur"],
      },
    },
  },
  required: ["cevap", "eylemler"],
} as const;

export interface SohbetBaglami {
  /** Bugün (İstanbul), YYYY-MM-DD. */
  bugun: string;
  sinav: { ad: string; tarih: string } | null;
  dersler: {
    kod: string; ad: string; vize: number | null; gereken: number | null; hedef: number;
    /** Hız çarpanı (1 = sayfa sayısı kadar; >1 uzun sürüyor). */
    hiz?: number;
    konular: { id: string; baslik: string; bitti: boolean }[];
  }[];
  /** Bugünden itibaren plan günleri, metin olarak. */
  plan: string[];
  kisitlar: { tarih: string; tur: "bos" | "hafif"; neden?: string | null }[];
  /** Son 7 günde işaretlenen adımlar, ders adıyla. */
  gecenHafta: string[];
  /** Son işaretten bu yana gün (hiç yoksa null). */
  araGun: number | null;
  /** Önceki mesajlar, eskiden yeniye (en çok 16). */
  gecmis: { rol: "ogrenci" | "beyin"; metin: string }[];
}

const GUNLER = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const gunAdi = (tarih: string) => GUNLER[parseISO(tarih).getDay()];

/** Önümüzdeki 14 günün takvimi: beyin "salı" deyince tarihi buradan bulur. */
export function onumuzdekiGunler(bugun: string, adet = 14): string {
  return Array.from({ length: adet }, (_, i) => {
    const t = format(addDays(parseISO(bugun), i), "yyyy-MM-dd");
    return `${t} ${gunAdi(t)}${i === 0 ? " (bugün)" : i === 1 ? " (yarın)" : ""}`;
  }).join(", ");
}

const KURALLAR =
  "Sen bu öğrencinin çalışma planlayıcısısın (Epoche'deki 'beyin'). Öğrenci: Ankara Üniversitesi açıköğretim Yönetim Bilişim Sistemleri, ikinci üniversite, çalışan bir yetişkin, adı Bera. " +
  "Sınavlar 20 soruluk çoktan seçmeli, her doğru 5 puan; yanlış doğruyu götürmüyor, hiçbir soru boş bırakılmaz. Hedef her dersi geçmek; her dersin finalde gereken doğrusu notundan hesaplanmış, aşağıda. " +
  "Konulardan eşit soru çıkmıyor; plan sınavın bütün konularını çalıştırır. KURAL: asla 'yetecek kadar konu seç', 'şu konuyu bırak', '12 doğru yeter' deme. " +
  "Final ara sınav dahil bütün dönemi kapsar (ANKUZEF). İngilizce (Temel Yabancı Dil) için öğrencinin kararı: konu çalışılmaz, yalnız sınavdan önceki son gün çıkmış soru çözülür; İngilizce konusu önerme. " +
  "Takvimi sen kurmazsın, kod kurar; sen yalnız aşağıdaki değişiklikleri isteyebilirsin. " +
  "Sade ve sıcak bir Türkçeyle, 'sen' diye yaz; kendinden birinci tekil söz et. Asla suçlama, utandırma, baskı yapma; ara verdiyse bunu normal karşıla. Saat/dakika söyleme, konu cinsinden konuş. Rakam ve tarih uydurma. Başlık, madde işareti, emoji kullanma.";

const EYLEM_KURALLARI =
  "Değişiklikler (eylemler) — yalnız öğrenci AÇIKÇA söylediyse ekle, tahmin etme:\n" +
  "- bitti: öğrenci bir konuyu bitirdiğini (okudum, izledim, çalıştım, bitirdim) söylediyse; unit_id aşağıdaki konu listesindeki kimlik olmalı. 'Biraz baktım', 'yarısını yaptım' bitti değildir: o zaman eylem ekleme, devam etmesini öner. Hangi konu olduğu belirsizse eylem ekleme, sor.\n" +
  "- bos_gun: öğrenci belli bir gün çalışamayacağını söylediyse (tarih, önümüzdeki günler listesinden).\n" +
  "- hafif_gun: belli bir gün az vakti olduğunu söylediyse.\n" +
  "- kisit_kaldir: daha önce boş/hafif dediği günü artık çalışabileceğini söylediyse.\n" +
  "- hiz: öğrenci bir dersin konularının kendisine beklenenden UZUN ya da KISA sürdüğünü söylediyse (ör. 'Matematik konuları çok uzun sürdü', 'İnkılap hızlı bitti'); ders_kodu ve yon (uzun/kisa). Plan o derse daha çok ya da daha az yer ayırır. Tek bir konunun zor olması değil, dersin genel hızı.\n" +
  "Yaptığın her değişikliği cevabında bir cümleyle söyle (ör. 'Türev'i bitti olarak işaretledim, salıyı boş bıraktım; plan yeniden kurulacak'). Değişiklik yoksa eylemler boş liste.";

/** Gemini istemi. `baslat`: öğrenci henüz yazmadı, haftanın sohbetini beyin açar. */
export function sohbetIstemi(b: SohbetBaglami, yeniMesaj: string | null): { sistem: string; metin: string } {
  const gorev = yeniMesaj == null
    ? "Görevin: haftanın sohbetini AÇMAK. Geçen haftayı bir iki cümleyle, suçlamadan özetle (aşağıdaki işaretlerden). Sonra öğrenciye en fazla 3 kısa soru sor: bu hafta işaretlemeyi unuttuğu ama bitirdiği konu var mı; önümüzdeki hafta çalışamayacağı ya da az vakti olan gün var mı; çalıştığı derslerin konuları beklediğinden uzun mu kısa mı sürdü. Bu mesajda eylem ekleme."
    : "Görevin: öğrencinin son mesajına cevap vermek ve söylediklerine göre değişiklikleri istemek. Kısa tut (en fazla 6 cümle). Gerekirse tek bir soruyla bitir.";
  const dersMetni = b.dersler.map((d) =>
    `- ${d.ad} (${d.kod}): ` + (d.gereken != null ? `vize ${d.vize}, finalde en az ${d.gereken} doğru, planın hedefi ${d.hedef}. ` : "vize notu yok. ") +
    (d.hiz && d.hiz !== 1 ? `Hız çarpanı ${d.hiz} (${d.hiz > 1 ? "konular ona uzun sürüyor" : "konular ona kısa sürüyor"}). ` : "") +
    `Konular: ${d.konular.map((k) => `[${k.id}] ${k.baslik}${k.bitti ? " (bitti)" : ""}`).join("; ")}`).join("\n");
  const metin = [
    `Bugün ${b.bugun} ${gunAdi(b.bugun)}. ${b.sinav ? `Yaklaşan sınav: ${b.sinav.ad}, ${b.sinav.tarih}.` : "Yaklaşan sınav bilinmiyor."}`,
    `Önümüzdeki günler: ${onumuzdekiGunler(b.bugun)}`,
    b.araGun == null ? "Öğrenci henüz hiç işaret yapmadı." : b.araGun >= 3 ? `Öğrenci ${b.araGun} gündür hiç işaret yapmadı (işaretlemeyi unutuyor olabilir; çalışmadıysa da suçlama).` : "Öğrenci son günlerde işaret yapıyor.",
    `Son 7 günde işaretlenenler:\n${b.gecenHafta.length ? b.gecenHafta.join("\n") : "- Hiç işaret yok."}`,
    `Dersler ve sınav konuları:\n${dersMetni}`,
    `Bugünden itibaren plan:\n${b.plan.length ? b.plan.join("\n") : "- Plan yok."}`,
    `Gün kısıtları: ${b.kisitlar.length ? b.kisitlar.map((k) => `${k.tarih} ${k.tur === "bos" ? "boş" : "hafif"}${k.neden ? ` (${k.neden})` : ""}`).join(", ") : "yok"}`,
    `Önceki konuşma:\n${b.gecmis.length ? b.gecmis.map((m) => `${m.rol === "ogrenci" ? "Bera" : "Beyin"}: ${m.metin}`).join("\n") : "- Yok."}`,
    yeniMesaj == null ? "" : `Bera'nın son mesajı: ${yeniMesaj}`,
  ].filter(Boolean).join("\n\n");
  return { sistem: `${KURALLAR}\n${gorev}\n${EYLEM_KURALLARI}`, metin };
}

const TARIH = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Beynin istediği değişiklikleri denetler. Bilinmeyen konu, bitmiş konu,
 * geçmiş ya da sınav sonrası gün, tekrar eden istek düşer. En çok 12 eylem.
 */
export function eylemleriDenetle(
  ham: unknown,
  o: {
    konular: Map<string, { baslik: string; ders_kodu: string; bitti: boolean }>; bugun: string; sinavTarihi: string | null;
    kisitlar: Map<string, "bos" | "hafif">;
    /** Ders kodu → adı (hiz için). */
    dersler?: Map<string, string>;
  },
): Eylem[] {
  const liste = Array.isArray(ham) ? ham : [];
  const cikti: Eylem[] = [];
  const gorulen = new Set<string>();
  for (const x of liste.slice(0, 20)) {
    if (!x || typeof x !== "object") continue;
    const e = x as { tur?: string; unit_id?: string; tarih?: string; neden?: string; ders_kodu?: string; yon?: string };
    const neden = typeof e.neden === "string" ? e.neden.slice(0, 120) : undefined;
    if (e.tur === "bitti") {
      const id = konuKimligi(e.unit_id, o.konular);
      const k = id ? o.konular.get(id) : undefined;
      if (!id || !k || k.bitti || gorulen.has(`b:${id}`)) continue;
      gorulen.add(`b:${id}`);
      cikti.push({ tur: "bitti", unit_id: id, baslik: k.baslik, ders_kodu: k.ders_kodu });
    } else if (e.tur === "hiz") {
      const ad = e.ders_kodu ? o.dersler?.get(e.ders_kodu) : undefined;
      if (!ad || (e.yon !== "uzun" && e.yon !== "kisa") || gorulen.has(`h:${e.ders_kodu}`)) continue;
      gorulen.add(`h:${e.ders_kodu}`);
      cikti.push({ tur: "hiz", ders_kodu: e.ders_kodu!, ad, yon: e.yon });
    } else if (e.tur === "bos_gun" || e.tur === "hafif_gun" || e.tur === "kisit_kaldir") {
      const t = e.tarih ?? "";
      if (!TARIH.test(t) || t < o.bugun || (o.sinavTarihi && t >= o.sinavTarihi) || gorulen.has(`g:${t}`)) continue;
      if (e.tur === "kisit_kaldir" && !o.kisitlar.has(t)) continue;
      gorulen.add(`g:${t}`);
      cikti.push(e.tur === "kisit_kaldir" ? { tur: e.tur, tarih: t } : { tur: e.tur, tarih: t, ...(neden ? { neden } : {}) });
    }
    if (cikti.length >= 12) break;
  }
  return cikti;
}

/**
 * Beynin yazdığı konu kimliği. Model kimliğin sonuna bazen fazladan harf
 * ekliyor (2 Aralık kuru denemesi: "ybs:unit:AAUF1105:k5Endpoint"): birebir
 * yoksa, başı bilinen bir kimlikle tutan EN UZUN kimlik alınır ve kalan kısım
 * rakamla başlamıyorsa kabul edilir (k1 ile k10 karışmasın).
 */
export function konuKimligi(ham: string | undefined, konular: Map<string, unknown>): string | null {
  if (!ham) return null;
  if (konular.has(ham)) return ham;
  let en: string | null = null;
  for (const id of Array.from(konular.keys())) {
    if (ham.startsWith(id) && !/^\d/.test(ham.slice(id.length)) && (!en || id.length > en.length)) en = id;
  }
  return en;
}

/** Beynin istediği ama uygulanamayan değişiklik sayısı (tekrarlar sayılmaz). */
export function reddedilenSayisi(ham: unknown, uygulanan: Eylem[]): number {
  const turler = new Set(["bitti", "bos_gun", "hafif_gun", "kisit_kaldir", "hiz"]);
  const istenen = new Set((Array.isArray(ham) ? ham : [])
    .filter((x) => x && typeof x === "object" && turler.has((x as { tur?: string }).tur ?? ""))
    .map((x) => { const e = x as { tur: string; unit_id?: string; tarih?: string; ders_kodu?: string }; return `${e.tur}:${e.unit_id ?? ""}:${e.tarih ?? ""}:${e.tur === "hiz" ? e.ders_kodu ?? "" : ""}`; }));
  return Math.max(0, istenen.size - uygulanan.length);
}

/** Cevabı temizler: biçim işaretleri, aşırı uzunluk. */
export function cevabiTemizle(ham: unknown): string | null {
  const s = String(ham ?? "").replace(/[*#_`>]+/g, "").replace(/\r/g, "")
    .split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");
  if (s.length < 5) return null;
  return s.slice(0, 1400);
}

/** Bir eylemin öğrenciye gösterilen kısa adı. */
export function eylemYazisi(e: Eylem): string {
  const gun = (t: string) => `${format(parseISO(t), "d.MM")} ${gunAdi(t)}`;
  if (e.tur === "bitti") return `${e.baslik} — bitti işaretlendi`;
  if (e.tur === "hiz") return `${e.ad}: konular ${e.yon === "uzun" ? "uzun sürüyor → plan bu derse daha çok yer ayıracak" : "kısa sürüyor → plan bu derse daha az yer ayıracak"}`;
  if (e.tur === "bos_gun") return `${gun(e.tarih)} boş gün`;
  if (e.tur === "hafif_gun") return `${gun(e.tarih)} hafif gün`;
  return `${gun(e.tarih)} yeniden çalışma günü`;
}

/** Bu haftanın (pazartesi başlangıçlı) beyin mesajı var mı — pazar kartı için. */
export function buHaftaKonusuldu(mesajlar: { rol: string; olusturma: string }[], bugun: string): boolean {
  const d = parseISO(bugun);
  const pazartesi = format(addDays(d, -(d.getDay() === 0 ? 6 : d.getDay() - 1)), "yyyy-MM-dd");
  return mesajlar.some((m) => m.rol === "beyin" && m.olusturma.slice(0, 10) >= pazartesi);
}
