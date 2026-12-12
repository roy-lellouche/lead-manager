import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";
import { normalizeRole, roleLandingPath } from "@/lib/roles";
import { STOCK_MOVEMENT_COLUMNS, type StockMovement } from "@/lib/stock-history";
import { HistoriqueClient, type HistoryProduct } from "./HistoriqueClient";

/** Nombre maximum de mouvements chargés (l'export CSV reprend la même liste). */
const LIMIT = 3000;

export default async function StockHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ produit?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).single();
  const role = normalizeRole(profile?.role);
  if (role !== "admin" && role !== "stockage" && role !== "secretaire") redirect(roleLandingPath(role));

  const { produit } = await searchParams;

  const [{ data: movements }, { data: products }, { data: profiles }] = await Promise.all([
    admin.from("stock_movements").select(STOCK_MOVEMENT_COLUMNS).order("created_at", { ascending: false }).limit(LIMIT),
    admin
      .from("products")
      .select("id, name, quantity, product_types ( name )")
      .order("display_order", { ascending: true })
      .order("name", { ascending: true }),
    admin.from("profiles").select("id, full_name, email"),
  ]);

  type ProductRow = { id: string; name: string; quantity: number; product_types: { name: string } | { name: string }[] | null };
  const productList: HistoryProduct[] = ((products || []) as unknown as ProductRow[]).map((p) => {
    const t = Array.isArray(p.product_types) ? p.product_types[0] : p.product_types;
    return { id: p.id, name: p.name, type: t?.name ?? null, quantity: p.quantity ?? 0 };
  });

  const people: Record<string, string> = {};
  for (const p of profiles || []) people[p.id] = p.full_name || p.email || "—";

  return (
    <HistoriqueClient
      movements={(movements || []) as StockMovement[]}
      products={productList}
      people={people}
      initialProductId={produit ?? ""}
      truncated={(movements?.length ?? 0) >= LIMIT}
    />
  );
}
