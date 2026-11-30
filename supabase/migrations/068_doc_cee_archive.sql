-- DOC CEE : le responsable CEE (ou l'admin) archive un dossier complet ;
-- il quitte la liste « En cours » et reste consultable dans « Archivés ».
ALTER TABLE cee_doc_requests
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS cee_doc_requests_archived_by_idx ON cee_doc_requests (archived_by);
