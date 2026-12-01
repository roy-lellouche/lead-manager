-- Suivi des SAV : commentaires du technicien / SAV (appel client daté, avancement).
CREATE TABLE IF NOT EXISTS sav_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sav_id UUID NOT NULL REFERENCES sav_requests(id) ON DELETE CASCADE,
  author_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  author_name TEXT,
  body TEXT NOT NULL DEFAULT '',
  -- Date et heure de l'appel téléphonique avec le client (NULL = pas d'appel).
  called_at TIMESTAMPTZ,
  -- Avancement indiqué : réglé / bientôt réglé (NULL = simple commentaire).
  progress TEXT CHECK (progress IN ('regle', 'bientot_regle')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sav_comments_sav_id_idx ON sav_comments (sav_id, created_at DESC);

-- Comme sav_requests : RLS sans politique, tout passe par les routes API (service role).
ALTER TABLE sav_comments ENABLE ROW LEVEL SECURITY;
