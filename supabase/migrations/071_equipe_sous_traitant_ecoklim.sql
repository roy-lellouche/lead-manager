-- Onglet « Équipe » : ajout de l'équipe 5 « Sous-traitant Ecoklim ».
-- Les contraintes CHECK (team BETWEEN 1 AND 4) passent à 1..5.

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname
      FROM pg_constraint c
     WHERE c.contype = 'c'
       AND c.conrelid IN ('public.team_installations'::regclass,
                          'public.team_day_notes'::regclass,
                          'public.team_day_files'::regclass)
       AND pg_get_constraintdef(c.oid) ILIKE '%team%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $$;

ALTER TABLE team_installations ADD CONSTRAINT team_installations_team_check CHECK (team BETWEEN 1 AND 5);
ALTER TABLE team_day_notes     ADD CONSTRAINT team_day_notes_team_check     CHECK (team BETWEEN 1 AND 5);
ALTER TABLE team_day_files     ADD CONSTRAINT team_day_files_team_check     CHECK (team BETWEEN 1 AND 5);
