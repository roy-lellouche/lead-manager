import { NextRequest, NextResponse } from "next/server";
import { canMarkComplete, canSeeAllDocumentRequests } from "@/lib/document-requests";
import { getDocumentRequestActor, loadAccessibleRequest, reloadRequest } from "@/lib/document-requests-server";

/** Modifier un dossier : statut (complet / à compléter), titre, interlocuteur, note. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getDocumentRequestActor();
  if (!actor) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const { id } = await params;
  const request = await loadAccessibleRequest(actor, id);
  if (!request) return NextResponse.json({ error: "Dossier introuvable" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (body.status === "complet") {
    if (!canMarkComplete(request))
      return NextResponse.json({ error: "Glissez d'abord le document dans le dossier" }, { status: 400 });
    update.status = "complet";
    update.completed_at = new Date().toISOString();
    update.completed_by = actor.userId;
  } else if (body.status === "a_completer") {
    update.status = "a_completer";
    update.completed_at = null;
    update.completed_by = null;
  }

  if (typeof body.title === "string") {
    const title = body.title.trim().slice(0, 200);
    if (!title) return NextResponse.json({ error: "Le titre est requis" }, { status: 400 });
    update.title = title;
  }
  if (typeof body.notes === "string") update.notes = body.notes.trim().slice(0, 2000) || null;

  if ("assigned_to" in body && canSeeAllDocumentRequests(actor.role)) {
    const assignedTo = typeof body.assigned_to === "string" && body.assigned_to ? body.assigned_to : null;
    if (assignedTo) {
      const { data: person } = await actor.adminClient
        .from("profiles")
        .select("id, deleted_at")
        .eq("id", assignedTo)
        .maybeSingle();
      if (!person || person.deleted_at)
        return NextResponse.json({ error: "Interlocuteur introuvable" }, { status: 400 });
    }
    update.assigned_to = assignedTo;
  }

  const { error } = await actor.adminClient.from("document_requests").update(update).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(await reloadRequest(actor, id));
}

/** Supprimer un dossier et ses fichiers : admin, secrétaire ou créateur. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getDocumentRequestActor();
  if (!actor) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const { id } = await params;
  const request = await loadAccessibleRequest(actor, id);
  if (!request) return NextResponse.json({ error: "Dossier introuvable" }, { status: 404 });
  if (!canSeeAllDocumentRequests(actor.role) && request.created_by !== actor.userId)
    return NextResponse.json({ error: "Suppression réservée à l'auteur du dossier" }, { status: 403 });

  const paths = (request.files ?? []).map((f) => f.storage_path);
  if (paths.length) await actor.adminClient.storage.from("documents").remove(paths);
  const { error } = await actor.adminClient.from("document_requests").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
