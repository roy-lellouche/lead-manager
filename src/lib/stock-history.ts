/** Historique du stockage : un mouvement = une variation de quantité d'un produit. */
export type StockMovementKind = "etat_initial" | "creation" | "entree" | "sortie" | "suppression";
export type StockMovementSource = "manuel" | "chantier" | "lead" | "autre" | "initial" | "reconstitue";

export interface StockMovement {
  id: string;
  created_at: string;
  product_id: string | null;
  product_name: string;
  product_type: string | null;
  kind: StockMovementKind;
  delta: number;
  qty_before: number | null;
  qty_after: number | null;
  source: StockMovementSource;
  reason: string | null;
  team: number | null;
  installation_id: string | null;
  client_name: string | null;
  lead_id: string | null;
  actor_id: string | null;
}

export const STOCK_MOVEMENT_COLUMNS =
  "id, created_at, product_id, product_name, product_type, kind, delta, qty_before, qty_after, source, reason, team, installation_id, client_name, lead_id, actor_id";

export const KIND_LABELS: Record<StockMovementKind, string> = {
  etat_initial: "État initial",
  creation: "Nouveau produit",
  entree: "Entrée",
  sortie: "Sortie",
  suppression: "Produit supprimé",
};

export const SOURCE_LABELS: Record<StockMovementSource, string> = {
  manuel: "Stockage",
  chantier: "Planning équipe",
  lead: "Fiche client",
  autre: "Hors application",
  initial: "Départ",
  reconstitue: "Reconstitué",
};

export type DirectionFilter = "tous" | "entrees" | "sorties";

export function matchesDirection(m: Pick<StockMovement, "delta" | "kind">, dir: DirectionFilter): boolean {
  if (dir === "entrees") return m.delta > 0;
  if (dir === "sorties") return m.delta < 0;
  return true;
}

/** Nom affiché d'un produit : « Type — Nom » quand le type apporte une info. */
export function productDisplayName(m: Pick<StockMovement, "product_name" | "product_type">): string {
  return m.product_type && m.product_type !== m.product_name ? `${m.product_type} — ${m.product_name}` : m.product_name;
}

/** Totaux d'entrées / sorties sur une liste de mouvements. */
export function totals(list: Pick<StockMovement, "delta" | "kind">[]) {
  let entrees = 0;
  let sorties = 0;
  for (const m of list) {
    if (m.kind === "etat_initial") continue;
    if (m.delta > 0) entrees += m.delta;
    else sorties += -m.delta;
  }
  return { entrees, sorties, net: entrees - sorties };
}

/** Clé de regroupement par jour (heure de Paris), ex. « 2026-12-14 ». */
export function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}
