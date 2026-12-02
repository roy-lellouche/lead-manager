import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getUserFromClient } from "@/lib/supabase/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireSavStaff, withPhotoUrls } from "@/lib/sav-server";
import { notifySavUpdate } from "@/lib/sav-notify";
import { isSavProgress, type SavRequest } from "@/lib/sav";

/** Ajoute un commentaire de suivi (appel client daté, avancement) et renvoie le SAV à jour. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const admin = createAdminClient();
  const auth = await requireSavStaff(async () => getUserFromClient(supabase), admin);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  const text = typeof body.body === "string" ? body.body.trim().slice(0, 5000) : "";
  const progress = isSavProgress(body.progress) ? body.progress : null;

  let calledAt: string | null = null;
  if (body.called_at) {
    const date = new Date(body.called_at);
    if (Number.isNaN(date.getTime()))
      return NextResponse.json({ error: "Date et heure de l'appel invalides" }, { status: 400 });
    calledAt = date.toISOString();
  }

  if (!text && !progress && !calledAt)
    return NextResponse.json({ error: "Le commentaire est vide." }, { status: 400 });

  const { data: sav } = await admin.from("sav_requests").select("*").eq("id", id).single();
  if (!sav) return NextResponse.json({ error: "SAV introuvable" }, { status: 404 });

  const { data: profile } = await admin
    .from("profiles")
    .select("full_name, email")
    .eq("id", auth.userId)
    .single();

  const { error } = await admin.from("sav_comments").insert({
    sav_id: id,
    author_id: auth.userId,
    author_name: profile?.full_name || profile?.email || null,
    body: text,
    called_at: calledAt,
    progress,
  });
  if (error) return NextResponse.json({ error: "Impossible d'enregistrer le commentaire" }, { status: 500 });

  await notifySavUpdate(admin, id, {
    event: calledAt ? "Appel client noté" : progress ? "Avancement mis à jour" : "Nouveau commentaire",
    actorId: auth.userId,
    appOrigin: req.nextUrl.origin,
  });
  const [updated] = await withPhotoUrls(admin, [sav as SavRequest]);
  return NextResponse.json(updated);
}
