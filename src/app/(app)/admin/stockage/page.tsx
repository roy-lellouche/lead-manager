import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { StockageClient } from "./StockageClient";
import { PageHeader } from "@/components/ui-kit/PageHeader";
import { normalizeRole, roleLandingPath } from "@/lib/roles";
import { getSessionUser } from "@/lib/supabase/session";

export default async function AdminStockagePage() {
  const user = await getSessionUser();

  if (!user) redirect("/login");

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  // Même page pour l'admin et le rôle stockage ; le secrétariat la consulte en lecture seule.
  const role = normalizeRole(profile?.role);
  if (role !== "admin" && role !== "stockage" && role !== "secretaire") {
    redirect(roleLandingPath(role));
  }

  const [productsRes, typesRes, suppliersRes] = await Promise.all([
    adminClient
      .from("products")
      .select(`
        *,
        product_types (
          id,
          name,
          display_order
        ),
        suppliers (
          id,
          name
        )
      `)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true }),
    adminClient
      .from("product_types")
      .select("*")
      .order("display_order", { ascending: true })
      .order("name", { ascending: true }),
    adminClient
      .from("suppliers")
      .select("*")
      .order("name", { ascending: true }),
  ]);

  const products = productsRes.data || [];
  const productTypes = typesRes.data || [];
  const suppliersList = suppliersRes.data || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stockage"
        subtitle="Gestion du matériel et des produits. Créez des fiches produit et gérez les quantités en stock."
      />

      <StockageClient
        initialProducts={products}
        initialProductTypes={productTypes}
        initialSuppliers={suppliersList}
        readOnly={role === "secretaire"}
      />
    </div>
  );
}
