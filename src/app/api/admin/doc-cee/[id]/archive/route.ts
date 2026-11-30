import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getUserFromClient } from "@/lib/supabase/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { canArchiveCeeDoc, type CeeDocRequest } from "@/lib/doc-cee";
import { requireCeeDocStaff, withCeeDocUrls } from "@/lib/doc-cee-server";

/**
 * POST { archived: true }  : archive un dossier complet (responsable CEE ou admin).
 * POST { archived: false } : le remet dans les dossiers en cours.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const admin = createAdminClient();
  const auth = await requireCeeDocStaff(async () => getUserFromClient(supabase), admin);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!canArchiveCeeDoc(auth.role)) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { archived?: unknown } | null;
  const archived = body?.archived !== false;

  const { data: existing } = await admin.from("cee_doc_requests").select("completed_at").eq("id", id).single();
  if (!existing) return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
  if (archived && !existing.completed_at)
    return NextResponse.json({ error: "Seul un dossier complet peut être archivé." }, { status: 400 });

  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("cee_doc_requests")
    .update(
      archived
        ? { archived_at: now, archived_by: auth.userId, updated_at: now }
        : { archived_at: null, archived_by: null, updated_at: now }
    )
    .eq("id", id)
    .select()
    .single();
  if (error || !data) return NextResponse.json({ error: "Enregistrement impossible." }, { status: 500 });

  const [row] = await withCeeDocUrls(admin, [data as CeeDocRequest]);
  return NextResponse.json(row);
}
