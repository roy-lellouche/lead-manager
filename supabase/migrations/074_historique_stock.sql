-- Historique du stockage : chaque variation de products.quantity est
-- enregistrée automatiquement par un trigger, quel que soit le chemin
-- (onglet Stockage, planning Équipe, matériel d'un lead, SQL direct).
-- Le contexte (motif, chantier, auteur) est transmis par les fonctions
-- move_product_stock / set_product_stock / delete_product_logged via des
-- réglages de transaction (set_config ... true).

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Pas de clé étrangère : l'historique survit à la suppression du produit.
  product_id UUID,
  product_name TEXT NOT NULL,
  product_type TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('etat_initial', 'creation', 'entree', 'sortie', 'suppression')),
  delta INTEGER NOT NULL DEFAULT 0,
  qty_before INTEGER,
  qty_after INTEGER,
  source TEXT NOT NULL DEFAULT 'autre'
    CHECK (source IN ('manuel', 'chantier', 'lead', 'autre', 'initial', 'reconstitue')),
  reason TEXT,
  team SMALLINT,
  installation_id UUID,
  client_name TEXT,
  lead_id UUID,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS stock_movements_created_idx ON public.stock_movements (created_at DESC);
CREATE INDEX IF NOT EXISTS stock_movements_product_idx ON public.stock_movements (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stock_movements_installation_idx ON public.stock_movements (installation_id);
CREATE INDEX IF NOT EXISTS stock_movements_lead_idx ON public.stock_movements (lead_id);

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

-- Lecture d'un réglage de contexte (vide → NULL).
CREATE OR REPLACE FUNCTION public.stock_ctx(p_key TEXT)
RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('stock.' || p_key, true), '')
$$;

CREATE OR REPLACE FUNCTION public.products_stock_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type TEXT;
  v_kind TEXT;
  v_delta INTEGER;
  v_row RECORD;
BEGIN
  IF TG_OP = 'DELETE' THEN v_row := OLD; ELSE v_row := NEW; END IF;
  SELECT name INTO v_type FROM product_types WHERE id = v_row.product_type_id;

  IF TG_OP = 'INSERT' THEN
    v_kind := 'creation';
    v_delta := COALESCE(NEW.quantity, 0);
  ELSIF TG_OP = 'DELETE' THEN
    v_kind := 'suppression';
    v_delta := -COALESCE(OLD.quantity, 0);
  ELSE
    IF NEW.quantity IS NOT DISTINCT FROM OLD.quantity THEN
      RETURN NEW;
    END IF;
    v_delta := COALESCE(NEW.quantity, 0) - COALESCE(OLD.quantity, 0);
    v_kind := CASE WHEN v_delta > 0 THEN 'entree' ELSE 'sortie' END;
  END IF;

  INSERT INTO stock_movements (
    product_id, product_name, product_type, kind, delta, qty_before, qty_after,
    source, reason, team, installation_id, client_name, lead_id, actor_id
  ) VALUES (
    v_row.id, v_row.name, v_type, v_kind, v_delta,
    CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE OLD.quantity END,
    CASE WHEN TG_OP = 'DELETE' THEN 0 ELSE NEW.quantity END,
    COALESCE(stock_ctx('source'), 'autre'),
    COALESCE(
      stock_ctx('reason'),
      CASE TG_OP
        WHEN 'INSERT' THEN 'Création de la fiche produit'
        WHEN 'DELETE' THEN 'Suppression de la fiche produit'
        ELSE 'Modification directe (hors application)'
      END
    ),
    stock_ctx('team')::SMALLINT,
    stock_ctx('installation_id')::UUID,
    stock_ctx('client'),
    stock_ctx('lead_id')::UUID,
    stock_ctx('actor')::UUID
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_stock_audit_trg ON public.products;
CREATE TRIGGER products_stock_audit_trg
AFTER INSERT OR DELETE OR UPDATE OF quantity ON public.products
FOR EACH ROW EXECUTE FUNCTION public.products_stock_audit();

-- Pose le contexte de la transaction en cours.
CREATE OR REPLACE FUNCTION public.set_stock_context(
  p_source TEXT, p_reason TEXT, p_actor UUID,
  p_team SMALLINT DEFAULT NULL, p_installation_id UUID DEFAULT NULL,
  p_client TEXT DEFAULT NULL, p_lead_id UUID DEFAULT NULL
) RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM set_config('stock.source', COALESCE(p_source, ''), true);
  PERFORM set_config('stock.reason', COALESCE(p_reason, ''), true);
  PERFORM set_config('stock.actor', COALESCE(p_actor::TEXT, ''), true);
  PERFORM set_config('stock.team', COALESCE(p_team::TEXT, ''), true);
  PERFORM set_config('stock.installation_id', COALESCE(p_installation_id::TEXT, ''), true);
  PERFORM set_config('stock.client', COALESCE(p_client, ''), true);
  PERFORM set_config('stock.lead_id', COALESCE(p_lead_id::TEXT, ''), true);
END;
$$;

-- Variation de stock avec motif. p_clamp = true : plancher à 0 (matériel des
-- leads, comportement historique) ; sinon refuse de passer sous zéro.
CREATE OR REPLACE FUNCTION public.move_product_stock(
  p_product_id UUID, p_delta INTEGER, p_source TEXT, p_reason TEXT, p_actor UUID,
  p_team SMALLINT DEFAULT NULL, p_installation_id UUID DEFAULT NULL,
  p_client TEXT DEFAULT NULL, p_lead_id UUID DEFAULT NULL, p_clamp BOOLEAN DEFAULT false
) RETURNS INTEGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  new_qty INTEGER;
BEGIN
  PERFORM set_stock_context(p_source, p_reason, p_actor, p_team, p_installation_id, p_client, p_lead_id);
  IF p_clamp THEN
    UPDATE products SET quantity = GREATEST(0, quantity + p_delta), updated_at = now()
     WHERE id = p_product_id
    RETURNING quantity INTO new_qty;
  ELSE
    UPDATE products SET quantity = quantity + p_delta, updated_at = now()
     WHERE id = p_product_id AND quantity + p_delta >= 0
    RETURNING quantity INTO new_qty;
    IF new_qty IS NULL THEN
      RAISE EXCEPTION 'STOCK_INSUFFISANT';
    END IF;
  END IF;
  RETURN new_qty;
END;
$$;

-- Correction manuelle de la quantité (onglet Stockage).
CREATE OR REPLACE FUNCTION public.set_product_stock(
  p_product_id UUID, p_quantity INTEGER, p_reason TEXT, p_actor UUID
) RETURNS INTEGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  new_qty INTEGER;
BEGIN
  PERFORM set_stock_context('manuel', p_reason, p_actor);
  UPDATE products SET quantity = GREATEST(0, p_quantity), updated_at = now()
   WHERE id = p_product_id
  RETURNING quantity INTO new_qty;
  RETURN new_qty;
END;
$$;

-- Suppression d'une fiche produit avec son auteur.
CREATE OR REPLACE FUNCTION public.delete_product_logged(p_product_id UUID, p_actor UUID)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM set_stock_context('manuel', 'Suppression de la fiche produit', p_actor);
  DELETE FROM products WHERE id = p_product_id;
END;
$$;

-- L'ancienne fonction reste utilisable (journalisée en « autre »).
CREATE OR REPLACE FUNCTION public.adjust_product_stock(p_product_id UUID, p_delta INTEGER)
RETURNS INTEGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  RETURN move_product_stock(p_product_id, p_delta, 'autre', NULL, NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.set_stock_context(TEXT, TEXT, UUID, SMALLINT, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.move_product_stock(UUID, INTEGER, TEXT, TEXT, UUID, SMALLINT, UUID, TEXT, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_product_stock(UUID, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_product_logged(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.adjust_product_stock(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_stock_context(TEXT, TEXT, UUID, SMALLINT, UUID, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.move_product_stock(UUID, INTEGER, TEXT, TEXT, UUID, SMALLINT, UUID, TEXT, UUID, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_product_stock(UUID, INTEGER, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_product_logged(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(UUID, INTEGER) TO service_role;

-- ── Reconstitution du passé ──────────────────────────────────────────
-- Avant cette migration, seules les réservations existantes laissent une
-- trace : on les reprend comme sorties « reconstituées » (stock avant/après
-- inconnu), puis on photographie le stock actuel comme point de départ.
INSERT INTO public.stock_movements (
  created_at, product_id, product_name, product_type, kind, delta, source, reason,
  team, installation_id, client_name, actor_id
)
SELECT ti.created_at, ti.product_id, COALESCE(p.name, ti.product_label, 'Produit supprimé'), pt.name,
       'sortie', -ti.quantity, 'reconstitue',
       'Sortie pour chantier (reconstituée)', ti.team, ti.id, ti.client_name, ti.created_by
  FROM public.team_installations ti
  LEFT JOIN public.products p ON p.id = ti.product_id
  LEFT JOIN public.product_types pt ON pt.id = p.product_type_id
 WHERE ti.stock_status = 'stock' AND ti.product_id IS NOT NULL;

INSERT INTO public.stock_movements (
  created_at, product_id, product_name, product_type, kind, delta, source, reason, client_name, lead_id
)
SELECT lm.created_at, lm.product_id, COALESCE(p.name, 'Produit supprimé'), pt.name,
       'sortie', -lm.quantity, 'reconstitue', 'Matériel affecté au client (reconstitué)',
       NULLIF(trim(concat_ws(' ', l.first_name, l.last_name)), ''), lm.lead_id
  FROM public.lead_materials lm
  LEFT JOIN public.products p ON p.id = lm.product_id
  LEFT JOIN public.product_types pt ON pt.id = p.product_type_id
  LEFT JOIN public.leads l ON l.id = lm.lead_id
 WHERE lm.quantity > 0;

INSERT INTO public.stock_movements (product_id, product_name, product_type, kind, delta, qty_before, qty_after, source, reason)
SELECT p.id, p.name, pt.name, 'etat_initial', 0, p.quantity, p.quantity, 'initial', 'Début de l''historique : stock constaté'
  FROM public.products p
  LEFT JOIN public.product_types pt ON pt.id = p.product_type_id;
