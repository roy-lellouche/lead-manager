-- Nouvelle catégorie de lead : « -70 % d'économie gaz fioul »
-- (affichée « Réduction 70 % gaz, fioul » dans l'import CSV).
ALTER TYPE lead_category ADD VALUE IF NOT EXISTS 'reduction_70_gaz_fioul' AFTER 'video_pac_atlantic_990';
