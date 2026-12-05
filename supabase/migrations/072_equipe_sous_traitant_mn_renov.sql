-- Onglet « Équipe » : ajout de l'équipe 6 « Sous-traitant MN RENOV ».
ALTER TABLE team_installations DROP CONSTRAINT IF EXISTS team_installations_team_check;
ALTER TABLE team_day_notes     DROP CONSTRAINT IF EXISTS team_day_notes_team_check;
ALTER TABLE team_day_files     DROP CONSTRAINT IF EXISTS team_day_files_team_check;
ALTER TABLE team_installations ADD CONSTRAINT team_installations_team_check CHECK (team BETWEEN 1 AND 6);
ALTER TABLE team_day_notes     ADD CONSTRAINT team_day_notes_team_check     CHECK (team BETWEEN 1 AND 6);
ALTER TABLE team_day_files     ADD CONSTRAINT team_day_files_team_check     CHECK (team BETWEEN 1 AND 6);
