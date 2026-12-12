import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeRole } from "@/lib/roles";
import type { UserRole } from "@/lib/types";
import {
  EQUIPE_DOCS_BUCKET,
  TEAMS,
  stockDeltas,
  summarizeTeamDays,
  type StockProductOption,
  type TeamDayDocs,
  type TeamDayFile,
  type TeamId,
  type TeamInstallation,
} from "@/lib/equipe";

export const EQUIPE_ROLES = ["admin", "secretaire", "stockage"] as const;

export type EquipeCaller = { userId: string; role: UserRole };

export async function requireEquipeStaff(
  getUser: () => Promise<{ id: string } | null>,
  admin: SupabaseClient
): Promise<EquipeCaller | { error: string; status: number }> {
  const user = await getUser();
  if (!user) return { error: "Non autorisé", status: 401 };
  const { data: profile } = await admin.from("profiles").select("role, deleted_at").eq("id", user.id).single();
  if (!profile || profile.deleted_at) return { error: "Accès refusé", status: 403 };
  const role = normalizeRole(profile.role);
  if (!role || !(EQUIPE_ROLES as readonly string[]).includes(role)) return { error: "Accès refusé", status: 403 };
  return { userId: user.id, role };
}

export async function listStockProducts(admin: SupabaseClient): Promise<StockProductOption[]> {
  const { data } = await admin
    .from("products")
    .select("id, name, quantity, product_types ( name, display_order )")
    .order("display_order", { ascending: true })
    .order("name", { ascending: true });
  type Row = { id: string; name: string; quantity: number; product_types: { name: string } | { name: string }[] | null };
  return ((data ?? []) as Row[]).map((p) => {
    const t = Array.isArray(p.product_types) ? p.product_types[0] : p.product_types;
    return { id: p.id, name: p.name, quantity: p.quantity ?? 0, type_name: t?.name ?? null };
  });
}

/** Libellé lisible d'un produit du stock (« Type — Nom »). */
export async function productLabel(admin: SupabaseClient, productId: string): Promise<string | null> {
  const [p] = (await listStockProducts(admin)).filter((x) => x.id === productId);
  if (!p) return null;
  return p.type_name && p.type_name !== p.name ? `${p.type_name} — ${p.name}` : p.name;
}

/** Contexte d'un mouvement de stock lié au planning, pour l'historique. */
export interface StockMoveContext {
  actorId: string;
  /** Créneau concerné (id connu avant l'insertion pour une création). */
  installationId: string;
  action: "creation" | "modification" | "suppression";
}

function teamName(team: number | null | undefined): string {
  return TEAMS.find((t) => t.id === team)?.name ?? (team ? `Équipe ${team}` : "");
}

function frDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

/** Motif lisible d'un mouvement de stock venant du planning Équipe. */
export function stockMoveReason(
  delta: number,
  slot: Pick<TeamInstallation, "client_name" | "team" | "install_date"> | null,
  action: StockMoveContext["action"]
): string {
  const client = slot?.client_name || "client inconnu";
  const where = slot ? ` — équipe ${teamName(slot.team)}, pose le ${frDate(slot.install_date)}` : "";
  if (delta < 0) return `Sortie pour le chantier ${client}${where}`;
  if (action === "suppression") return `Retour en stock : chantier ${client} supprimé du planning`;
  return `Retour en stock : chantier ${client} modifié (matériel changé ou plus pris du stock)`;
}

/**
 * Applique les variations de stock entre deux états d'un créneau. Les remises
 * en stock passent d'abord ; si un retrait échoue (stock insuffisant), tout ce
 * qui a déjà été appliqué est annulé. Chaque variation est inscrite dans
 * l'historique du stockage avec son motif.
 */
export async function applyStockChange(
  admin: SupabaseClient,
  before: Pick<TeamInstallation, "product_id" | "quantity" | "stock_status" | "client_name" | "team" | "install_date"> | null,
  after: Pick<TeamInstallation, "product_id" | "quantity" | "stock_status" | "client_name" | "team" | "install_date"> | null,
  ctx: StockMoveContext
): Promise<{ ok: true; rollback: () => Promise<void> } | { ok: false; error: string }> {
  const entries = [...stockDeltas(before, after)].sort((a, b) => b[1] - a[1]);
  const slot = after ?? before;
  const applied: [string, number][] = [];
  const move = (id: string, delta: number, reason: string) =>
    admin.rpc("move_product_stock", {
      p_product_id: id,
      p_delta: delta,
      p_source: "chantier",
      p_reason: reason,
      p_actor: ctx.actorId,
      p_team: slot?.team ?? null,
      p_installation_id: ctx.installationId,
      p_client: slot?.client_name ?? null,
    });
  const rollback = async () => {
    for (const [id, delta] of applied.reverse()) {
      await move(id, -delta, "Annulation automatique (l'enregistrement du créneau a échoué)");
    }
  };
  for (const [id, delta] of entries) {
    const { error } = await move(id, delta, stockMoveReason(delta, slot, ctx.action));
    if (error) {
      await rollback();
      return {
        ok: false,
        error: error.message.includes("STOCK_INSUFFISANT")
          ? "Stock insuffisant pour cette pompe à chaleur : marquez-la « à commander »."
          : "Impossible de mettre à jour le stock.",
      };
    }
    applied.push([id, delta]);
  }
  return { ok: true, rollback };
}

export async function listTeamDaySummaries(admin: SupabaseClient, from: string, to: string) {
  const [{ data: files }, { data: notes }] = await Promise.all([
    admin.from("team_day_files").select("team, day").gte("day", from).lte("day", to),
    admin.from("team_day_notes").select("team, day, note").gte("day", from).lte("day", to),
  ]);
  return summarizeTeamDays(files ?? [], notes ?? []);
}

export async function loadTeamDayDocs(admin: SupabaseClient, team: TeamId, day: string): Promise<TeamDayDocs> {
  const [{ data: files }, { data: note }] = await Promise.all([
    admin.from("team_day_files").select("*").eq("team", team).eq("day", day).order("created_at"),
    admin.from("team_day_notes").select("note").eq("team", team).eq("day", day).maybeSingle(),
  ]);
  const list = (files ?? []) as TeamDayFile[];
  const urlByPath = new Map<string, string>();
  if (list.length) {
    const { data } = await admin.storage.from(EQUIPE_DOCS_BUCKET).createSignedUrls(list.map((f) => f.path), 3600);
    for (const item of data ?? []) if (item.path && item.signedUrl) urlByPath.set(item.path, item.signedUrl);
  }
  return {
    team,
    day,
    note: note?.note ?? "",
    files: list.map((f) => ({ ...f, url: urlByPath.get(f.path) ?? "" })),
  };
}
