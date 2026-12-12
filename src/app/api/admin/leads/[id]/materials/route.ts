import { NextRequest, NextResponse } from "next/server";
import { createClientFromRequest } from "@/lib/supabase/route-handler";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserFromClient } from "@/lib/supabase/session";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: leadId } = await params;
  const { supabase } = await createClientFromRequest(_request);
  const user = await getUserFromClient(supabase);

  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  const role = profile?.role?.toString().trim().toLowerCase();
  if (role !== "admin" && role !== "secretaire") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const { data, error } = await adminClient
    .from("lead_materials")
    .select(`
      id,
      product_id,
      quantity,
      products (
        id,
        name,
        price,
        product_types (
          id,
          name
        )
      )
    `)
    .eq("lead_id", leadId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data || []);
}

/** En-tête requis pour éviter les anciens clients en boucle (sans ce header = 403). */
const CLIENT_VERSION_HEADER = "x-lead-form-version";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (request.headers.get(CLIENT_VERSION_HEADER) !== "2") {
    return NextResponse.json(
      { error: "Client obsolète. Merci de rafraîchir la page (F5)." },
      { status: 403 }
    );
  }
  const { id: leadId } = await params;
  const { supabase } = await createClientFromRequest(request);
  const user = await getUserFromClient(supabase);

  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  const role = profile?.role?.toString().trim().toLowerCase();
  if (role !== "admin" && role !== "secretaire") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const body = await request.json();
  const materials = Array.isArray(body.materials) ? body.materials : [];

  const { data: leadRow } = await adminClient
    .from("leads")
    .select("first_name, last_name")
    .eq("id", leadId)
    .maybeSingle();
  const clientName =
    [leadRow?.first_name, leadRow?.last_name].filter(Boolean).join(" ").trim() || "sans nom";

  // Récupérer les anciennes entrées pour calculer le delta de stock
  const { data: oldMaterials } = await adminClient
    .from("lead_materials")
    .select("product_id, quantity")
    .eq("lead_id", leadId);

  const oldByProduct: Record<string, number> = {};
  for (const m of oldMaterials || []) {
    oldByProduct[m.product_id] = (oldByProduct[m.product_id] || 0) + (m.quantity || 1);
  }

  // Supprimer les anciennes entrées
  await adminClient
    .from("lead_materials")
    .delete()
    .eq("lead_id", leadId);

  const newByProduct: Record<string, number> = {};
  if (materials.length > 0) {
    const toInsert = materials
      .filter((m: { product_id: string; quantity?: number }) => m.product_id)
      .map((m: { product_id: string; quantity?: number }) => {
        const qty = Math.max(1, m.quantity ?? 1);
        newByProduct[m.product_id] = (newByProduct[m.product_id] || 0) + qty;
        return {
          lead_id: leadId,
          product_id: m.product_id,
          quantity: qty,
        };
      });

    const { error: insertError } = await adminClient
      .from("lead_materials")
      .insert(toInsert);

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
  }

  // Mettre à jour le stock : delta = ancienne_qty - nouvelle_qty (positif = on remet en stock)
  const allProductIds = new Set([
    ...Object.keys(oldByProduct),
    ...Object.keys(newByProduct),
  ]);
  for (const productId of allProductIds) {
    const oldQty = oldByProduct[productId] || 0;
    const newQty = newByProduct[productId] || 0;
    const delta = oldQty - newQty;
    if (delta !== 0) {
      await adminClient.rpc("move_product_stock", {
        p_product_id: productId,
        p_delta: delta,
        p_source: "lead",
        p_reason:
          delta < 0
            ? `Matériel affecté au client ${clientName}`
            : `Retour en stock : matériel retiré du client ${clientName}`,
        p_actor: user.id,
        p_client: clientName,
        p_lead_id: leadId,
        p_clamp: true,
      });
    }
  }

  const { data } = await adminClient
    .from("lead_materials")
    .select(`
      id,
      product_id,
      quantity,
      products (
        id,
        name,
        price,
        product_types (
          id,
          name
        )
      )
    `)
    .eq("lead_id", leadId);

  return NextResponse.json(data || []);
}
