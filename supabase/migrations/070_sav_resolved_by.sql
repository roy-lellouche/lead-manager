-- SAV résolu : quelle société l'a réglé (RS ou ENR). NULL tant que le SAV n'est pas résolu.
ALTER TABLE sav_requests ADD COLUMN IF NOT EXISTS resolved_by TEXT
  CHECK (resolved_by IN ('rs', 'enr'));
