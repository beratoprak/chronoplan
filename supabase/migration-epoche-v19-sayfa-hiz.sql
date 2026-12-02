-- Epoche v19 — Konu büyüklüğü sayfa sayısından, hız Bera'dan (2 Aralık 2026).
--
-- Bera: "hangi konuya kaç saat ayrılacağını nereden biliyorsun, kendi kafandan
-- iş yapma." Karar (A): planlayıcı konunun büyüklüğünü kitap bölümünün sayfa
-- sayısından alır; sonra pazar sohbetinde "bu ders uzun/kısa geldi" denince o
-- dersin hız çarpanı değişir. Öğrenciye saat gösterilmez.
-- Tekrar çalıştırmak zararsız.

-- 1) Konunun kitap bölümü sayfa sayısı (YBS motoru `npm run sayfa` doldurur).
ALTER TABLE public.ybs_units ADD COLUMN IF NOT EXISTS sayfa integer;

-- 2) Ders hız çarpanı: 1 = sayfa sayısının söylediği kadar; >1 uzun sürüyor,
--    <1 kısa sürüyor. Beyin sohbeti yazar (0,5 – 2 arası).
CREATE TABLE IF NOT EXISTS public.ybs_ders_hiz (
  id          text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  ders_kodu   text NOT NULL,
  carpan      numeric NOT NULL DEFAULT 1 CHECK (carpan >= 0.5 AND carpan <= 2),
  guncelleme  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, ders_kodu)
);

ALTER TABLE public.ybs_ders_hiz ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY ybs_ders_hiz_owner ON public.ybs_ders_hiz
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
