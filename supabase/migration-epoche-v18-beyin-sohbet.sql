-- Epoche v18 — Beyinle sohbet (Plan v5, 2 Aralık 2026; YBS PLAN-SISTEM.md bölüm 10).
--
-- Bera her pazar (ve istediği an) Epoche'de beyinle konuşur. Beyin haftayı sorar;
-- "bitirdim" dediği konuyu işaretler, "şu gün çalışamam" dediği günü planda boş
-- bırakır. Takvimi yine kod kurar: beyin yalnız bu tablolara yazar, plan bunları okur.
-- Tekrar çalıştırmak zararsız.

-- 1) Sohbet mesajları. `eylemler`: beynin o mesajla uyguladığı değişiklikler
--    (geri almak için önceki hâlleriyle). Sunucu (/api/beyin) yazar.
CREATE TABLE IF NOT EXISTS public.ybs_beyin_mesaj (
  id           text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  rol          text NOT NULL CHECK (rol IN ('ogrenci', 'beyin')),
  metin        text NOT NULL,
  eylemler     jsonb NOT NULL DEFAULT '[]'::jsonb,
  geri_alindi  boolean NOT NULL DEFAULT false,
  model        text,
  olusturma    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ybs_beyin_mesaj_user ON public.ybs_beyin_mesaj (user_id, olusturma DESC);

-- 2) Gün kısıtları: "bos" = o gün çalışma yok, "hafif" = o gün tek ders, yarım iş.
--    Planlayıcı okur; konu atılmaz, iş öbür günlere dağılır.
CREATE TABLE IF NOT EXISTS public.ybs_plan_kisit (
  id         text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tarih      date NOT NULL,
  tur        text NOT NULL CHECK (tur IN ('bos', 'hafif')),
  neden      text,
  kaynak     text NOT NULL DEFAULT 'beyin',
  olusturma  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, tarih)
);

ALTER TABLE public.ybs_beyin_mesaj ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ybs_plan_kisit ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY ybs_beyin_mesaj_owner ON public.ybs_beyin_mesaj
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE POLICY ybs_plan_kisit_owner ON public.ybs_plan_kisit
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
