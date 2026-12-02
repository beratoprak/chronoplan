// ============================================================
// Epoche — Beyinle sohbet (Plan v5, 2 Aralık 2026)
//
// POST /api/beyin  (Authorization: Bearer <oturum>)
//   { baslat: true }         → beyin haftanın sohbetini açar (eylem yok)
//   { mesaj: "..." }         → Bera yazar, beyin cevaplar ve değişiklikleri uygular
//   { geriAl: "<mesaj id>" } → o beyin mesajının değişiklikleri geri alınır
//   → { mesajlar: [...yeni], planYenile: boolean }
//
// Beyin (Gemini) yalnız ister; değişiklikleri `eylemleriDenetle` süzer ve
// burada kod uygular: konuya Oku işareti, gün kısıtı. Takvimi planlayıcı kurar
// (istemci `planYenile` gelince planı yeniden kurar). Anahtar (GEMINI_API_KEY)
// yalnız sunucuda; hizmet yalnız YBS_USER_ID'ye (anahtar onun).
// ============================================================

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  BEYIN_SEMASI, cevabiTemizle, eylemleriDenetle, reddedilenSayisi, sohbetIstemi,
  type Eylem, type SohbetBaglami, type SohbetMesaji,
} from "@/lib/beyin-sohbet";
import { geminiSor, GeminiHatasi } from "@/lib/gemini-sunucu";
import { ADIMLAR, durumuTuret, ilerlemeKatsayisi, type Adimlar } from "@/lib/ilerleme";
import { gerekenDogru, hedefDogru, hizSinirla, HIZ_ADIMI, kapsamda } from "@/lib/final-hedef";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MESAJ_SINIRI = 1500;

function ayarlar() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const servis = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const sahip = process.env.YBS_USER_ID;
  const gemini = process.env.GEMINI_API_KEY;
  if (!url || !servis || !sahip) return null;
  return { url, servis, sahip, gemini };
}

const bugunIst = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
const yeniId = (sahip: string) => `${sahip}:beyin:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

type Ilerleme = { unit_id: string; adimlar?: Adimlar | null; durum?: string; [k: string]: unknown };

async function baglamKur(db: SupabaseClient, sahip: string, bugun: string) {
  const [units, courses, progress, grades, plan, kisitlar, events, gecmis, hizlar] = await Promise.all([
    db.from("ybs_units").select("id,ders_kodu,baslik,tip,dilim,konu_no,deleted_at").eq("user_id", sahip),
    db.from("ybs_courses").select("kod,ad,yariyil").eq("user_id", sahip),
    db.from("ybs_unit_progress").select("*").eq("user_id", sahip),
    db.from("ybs_grades").select("ders_kodu,vize").eq("user_id", sahip),
    db.from("ybs_haftalik_plan").select("tarih,gun_turu,ders_kodu,tur,parcalar,sira").eq("user_id", sahip).gte("tarih", bugun).order("tarih").order("sira").limit(120),
    db.from("ybs_plan_kisit").select("tarih,tur,neden").eq("user_id", sahip).gte("tarih", bugun).order("tarih"),
    db.from("events").select("title,date").eq("user_id", sahip).eq("is_managed", true).is("deleted_at", null).order("date"),
    db.from("ybs_beyin_mesaj").select("rol,metin,olusturma").eq("user_id", sahip).order("olusturma", { ascending: false }).limit(16),
    db.from("ybs_ders_hiz").select("ders_kodu,carpan").eq("user_id", sahip),
  ]);
  // Tablo yoksa (v19 çalışmadıysa) hız 1 sayılır.
  const hiz = new Map((hizlar.data ?? []).map((h) => [h.ders_kodu as string, Number(h.carpan)]));
  for (const r of [units, courses, progress, plan, kisitlar, gecmis]) if (r.error) throw new Error(r.error.message);

  const dun = new Date(Date.parse(`${bugun}T00:00:00+03:00`) - 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const sinavOlay = (events.data ?? []).find((e) => /ara sınav|final/i.test(String(e.title)) && String(e.date).slice(0, 10) >= dun);
  const dilim = sinavOlay && /final/i.test(String(sinavOlay.title)) ? "final" : "vize";
  const ad = new Map((courses.data ?? []).map((c) => [c.kod as string, c.ad as string]));
  const ilerleme = new Map((progress.data ?? []).map((p) => [p.unit_id as string, p as Ilerleme]));
  const bitti = (id: string) => ilerlemeKatsayisi(ilerleme.get(id) as never, ADIMLAR) >= 1;
  const vize = new Map((grades.data ?? []).map((g) => [g.ders_kodu as string, g.vize == null ? null : Number(g.vize)]));

  // Final ara sınav dahil bütün dönemi kapsar (ANKUZEF, 2 Aralık).
  const konular = (units.data ?? []).filter((u) => u.tip === "konu" && !u.deleted_at && kapsamda(u as { dilim: "vize" | "final" | null }, dilim))
    .sort((a, b) => String(a.ders_kodu).localeCompare(String(b.ders_kodu)) || (a.konu_no ?? 0) - (b.konu_no ?? 0));
  const konuHaritasi = new Map(konular.map((u) => [u.id as string, { baslik: u.baslik as string, ders_kodu: u.ders_kodu as string, bitti: bitti(u.id as string) }]));
  const kodlar = Array.from(new Set(konular.map((u) => u.ders_kodu as string)));

  const yediGun = new Date(Date.now() - 7 * 864e5).toISOString();
  const unitAd = new Map((units.data ?? []).map((u) => [u.id as string, u]));
  const gecenHafta: string[] = [];
  let sonIsaret: string | null = null;
  for (const p of progress.data ?? []) {
    const adimlar = Object.entries((p.adimlar ?? {}) as Record<string, string | null>).filter(([, z]) => z);
    for (const [, z] of adimlar) if (!sonIsaret || z! > sonIsaret) sonIsaret = z!;
    const yeni = adimlar.filter(([, z]) => z! >= yediGun).map(([a]) => a);
    const u = unitAd.get(p.unit_id as string);
    if (yeni.length && u) gecenHafta.push(`- ${ad.get(u.ders_kodu as string) ?? u.ders_kodu}: ${u.baslik} (${yeni.join(", ")})`);
  }
  const araGun = sonIsaret ? Math.max(0, Math.round((Date.parse(`${bugun}T12:00:00+03:00`) - Date.parse(sonIsaret)) / 864e5)) : null;

  const gunler = new Map<string, string[]>();
  for (const s of plan.data ?? []) {
    const t = String(s.tarih).slice(0, 10);
    const l = gunler.get(t) ?? [];
    if (s.gun_turu === "sinav") l.push("sınav günü");
    else if (s.gun_turu === "bos" || !s.ders_kodu) l.push("boş gün");
    else l.push(`${ad.get(s.ders_kodu) ?? s.ders_kodu}${s.tur === "tekrar" ? " tekrar" : `: ${((s.parcalar ?? []) as { baslik: string }[]).map((p) => p.baslik).join(", ")}`}`);
    gunler.set(t, l);
  }

  const baglam: SohbetBaglami = {
    bugun,
    sinav: sinavOlay ? { ad: String(sinavOlay.title), tarih: String(sinavOlay.date).slice(0, 10) } : null,
    dersler: kodlar.map((kod) => ({
      kod, ad: ad.get(kod) ?? kod, vize: vize.get(kod) ?? null, gereken: gerekenDogru(vize.get(kod)), hedef: hedefDogru(vize.get(kod)), hiz: hiz.get(kod) ?? 1,
      konular: konular.filter((u) => u.ders_kodu === kod).map((u) => ({ id: u.id as string, baslik: u.baslik as string, bitti: bitti(u.id as string) })),
    })),
    plan: Array.from(gunler.entries()).slice(0, 21).map(([t, l]) => `${t}: ${Array.from(new Set(l)).join(" + ")}`),
    kisitlar: (kisitlar.data ?? []).map((k) => ({ tarih: String(k.tarih).slice(0, 10), tur: k.tur, neden: k.neden })),
    gecenHafta: gecenHafta.slice(0, 30),
    araGun,
    gecmis: [...(gecmis.data ?? [])].reverse().map((m) => ({ rol: m.rol, metin: String(m.metin).slice(0, 600) })),
  };
  return {
    baglam, konuHaritasi, ilerleme, kisitHaritasi: new Map(baglam.kisitlar.map((k) => [k.tarih, k.tur])),
    dersHaritasi: new Map(baglam.dersler.map((d) => [d.kod, d.ad])),
  };
}

async function ilerlemeYaz(db: SupabaseClient, sahip: string, unitId: string, mevcut: Ilerleme | undefined, adimlar: Adimlar) {
  const { error } = await db.from("ybs_unit_progress").upsert({
    ...(mevcut ?? {}), unit_id: unitId, user_id: sahip, adimlar,
    durum: durumuTuret(adimlar), son_temas_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }, { onConflict: "unit_id" });
  if (error) throw new Error(error.message);
}

/** Eylemleri uygular; her birine geri almak için önceki hâlini yazar. */
async function uygula(db: SupabaseClient, sahip: string, eylemler: Eylem[], ilerleme: Map<string, Ilerleme>): Promise<Eylem[]> {
  const yapilan: Eylem[] = [];
  for (const e of eylemler) {
    if (e.tur === "bitti") {
      const mevcut = ilerleme.get(e.unit_id);
      const onceki = (mevcut?.adimlar ?? {}) as Adimlar;
      await ilerlemeYaz(db, sahip, e.unit_id, mevcut, { ...onceki, oku: new Date().toISOString() });
      yapilan.push({ ...e, onceki });
    } else if (e.tur === "hiz") {
      const { data: eski } = await db.from("ybs_ders_hiz").select("carpan").eq("user_id", sahip).eq("ders_kodu", e.ders_kodu).maybeSingle();
      const onceki = eski ? Number(eski.carpan) : null;
      const yeni = hizSinirla((onceki ?? 1) * (e.yon === "uzun" ? HIZ_ADIMI : 1 / HIZ_ADIMI));
      const { error } = await db.from("ybs_ders_hiz").upsert({
        id: `${sahip}:${e.ders_kodu}`, user_id: sahip, ders_kodu: e.ders_kodu, carpan: yeni, guncelleme: new Date().toISOString(),
      }, { onConflict: "id" });
      if (error) throw new Error(error.message);
      yapilan.push({ ...e, onceki, yeni });
    } else {
      const { data: eski } = await db.from("ybs_plan_kisit").select("tur,neden").eq("user_id", sahip).eq("tarih", e.tarih).maybeSingle();
      const onceki = eski ? { tur: eski.tur as "bos" | "hafif", neden: eski.neden as string | null } : null;
      if (e.tur === "kisit_kaldir") {
        const { error } = await db.from("ybs_plan_kisit").delete().eq("user_id", sahip).eq("tarih", e.tarih);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await db.from("ybs_plan_kisit").upsert({
          id: `${sahip}:${e.tarih}`, user_id: sahip, tarih: e.tarih, tur: e.tur === "bos_gun" ? "bos" : "hafif",
          neden: e.neden ?? null, kaynak: "beyin", olusturma: new Date().toISOString(),
        }, { onConflict: "id" });
        if (error) throw new Error(error.message);
      }
      yapilan.push({ ...e, onceki });
    }
  }
  return yapilan;
}

async function geriAl(db: SupabaseClient, sahip: string, mesajId: string) {
  const { data: m, error } = await db.from("ybs_beyin_mesaj").select("*").eq("id", mesajId).eq("user_id", sahip).maybeSingle();
  if (error) throw new Error(error.message);
  if (!m || m.rol !== "beyin" || m.geri_alindi) return false;
  for (const e of (m.eylemler ?? []) as Eylem[]) {
    if (e.tur === "bitti") {
      const { data: mevcut } = await db.from("ybs_unit_progress").select("*").eq("unit_id", e.unit_id).eq("user_id", sahip).maybeSingle();
      await ilerlemeYaz(db, sahip, e.unit_id, (mevcut ?? undefined) as Ilerleme | undefined, (e.onceki ?? {}) as Adimlar);
    } else if (e.tur === "hiz") {
      const { error: h } = e.onceki == null
        ? await db.from("ybs_ders_hiz").delete().eq("user_id", sahip).eq("ders_kodu", e.ders_kodu)
        : await db.from("ybs_ders_hiz").update({ carpan: e.onceki, guncelleme: new Date().toISOString() }).eq("user_id", sahip).eq("ders_kodu", e.ders_kodu);
      if (h) throw new Error(h.message);
    } else if (e.onceki) {
      const { error: h } = await db.from("ybs_plan_kisit").upsert({
        id: `${sahip}:${e.tarih}`, user_id: sahip, tarih: e.tarih, tur: e.onceki.tur, neden: e.onceki.neden ?? null, kaynak: "beyin",
      }, { onConflict: "id" });
      if (h) throw new Error(h.message);
    } else {
      const { error: h } = await db.from("ybs_plan_kisit").delete().eq("user_id", sahip).eq("tarih", e.tarih);
      if (h) throw new Error(h.message);
    }
  }
  const { error: h } = await db.from("ybs_beyin_mesaj").update({ geri_alindi: true }).eq("id", mesajId).eq("user_id", sahip);
  if (h) throw new Error(h.message);
  return true;
}

export async function POST(request: Request): Promise<Response> {
  const a = ayarlar();
  if (!a) return Response.json({ error: "Beyin hizmeti kurulmamış (Supabase / YBS_USER_ID)" }, { status: 503 });
  const jwt = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!jwt) return Response.json({ error: "Giriş gerekli" }, { status: 401 });
  const db = createClient(a.url, a.servis, { auth: { persistSession: false } });
  const { data: kim } = await db.auth.getUser(jwt);
  if (!kim.user || kim.user.id !== a.sahip) return Response.json({ error: "Bu hesapta beyin yok" }, { status: 403 });

  const istek = (await request.json().catch(() => ({}))) as { mesaj?: string; baslat?: boolean; geriAl?: string };
  try {
    if (istek.geriAl) {
      const oldu = await geriAl(db, a.sahip, istek.geriAl);
      return Response.json({ mesajlar: [], planYenile: oldu, geriAlinan: oldu ? istek.geriAl : null });
    }
    if (!a.gemini) return Response.json({ error: "Beynin anahtarı Epoche'ye henüz eklenmedi (Vercel → GEMINI_API_KEY)." }, { status: 503 });
    const mesaj = typeof istek.mesaj === "string" ? istek.mesaj.trim().slice(0, MESAJ_SINIRI) : "";
    if (!mesaj && !istek.baslat) return Response.json({ error: "Mesaj boş" }, { status: 400 });

    const bugun = bugunIst();
    const { baglam, konuHaritasi, ilerleme, kisitHaritasi, dersHaritasi } = await baglamKur(db, a.sahip, bugun);
    const { sistem, metin } = sohbetIstemi(baglam, mesaj || null);
    const { model, yanit } = await geminiSor<{ cevap?: string; eylemler?: unknown }>({ anahtar: a.gemini, sistem, metin, sema: BEYIN_SEMASI, sicaklik: 0.5 });
    const temiz = cevabiTemizle(yanit.cevap);
    if (!temiz) throw new GeminiHatasi("Beyin boş cevap verdi");
    // Açılış mesajında eylem yok; öğrenci bir şey söylemeden plan değişmez.
    const istenen = mesaj ? eylemleriDenetle(yanit.eylemler, { konular: konuHaritasi, bugun, sinavTarihi: baglam.sinav?.tarih ?? null, kisitlar: kisitHaritasi, dersler: dersHaritasi }) : [];
    const yapilan = await uygula(db, a.sahip, istenen, ilerleme);
    // Beyin bir şeyi yaptığını söyleyip kod onu uygulayamadıysa öğrenci yanılmasın.
    const reddedilen = mesaj ? reddedilenSayisi(yanit.eylemler, yapilan) : 0;
    const cevap = reddedilen
      ? `${temiz}\n\n(Not: istediğim ${reddedilen} değişikliği uygulayamadım; yapılanlar aşağıda yazanlar. Eksik kalan konuyu adıyla bir daha yazarsan ya da ders sayfasından işaretlersen tamam olur.)`
      : temiz;

    const simdi = Date.now();
    const satirlar: SohbetMesaji[] = [];
    if (mesaj) satirlar.push({ id: yeniId(a.sahip), rol: "ogrenci", metin: mesaj, eylemler: [], geri_alindi: false, olusturma: new Date(simdi).toISOString() });
    satirlar.push({ id: yeniId(a.sahip), rol: "beyin", metin: cevap, eylemler: yapilan, geri_alindi: false, olusturma: new Date(simdi + 1).toISOString() });
    const { error } = await db.from("ybs_beyin_mesaj").insert(satirlar.map((s) => ({ ...s, user_id: a.sahip, model: s.rol === "beyin" ? model : null })));
    if (error) throw new Error(error.message);
    return Response.json({ mesajlar: satirlar, planYenile: yapilan.length > 0 });
  } catch (e) {
    const yazi = e instanceof Error ? e.message : String(e);
    const tabloYok = /ybs_beyin_mesaj|ybs_plan_kisit|ybs_ders_hiz/.test(yazi) && /does not exist|schema cache/.test(yazi);
    return Response.json({ error: tabloYok ? "Veritabanı güncellemesi bekleniyor (migration-epoche-v18-beyin-sohbet.sql)." : `Beyin cevap veremedi: ${yazi}` }, { status: e instanceof GeminiHatasi ? 502 : 500 });
  }
}
