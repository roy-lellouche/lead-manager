import { NextRequest, NextResponse } from "next/server";
import { getDocumentRequestActor, reloadRequest } from "@/lib/document-requests-server";

/** Créer un dossier « document à récupérer ». */
export async function POST(req: NextRequest) {
  const actor = await getDocumentRequestActor();
  if (!actor) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const { userId, role, adminClient } = actor;

  const body = await req.json().catch(() => ({}));
  // Plusieurs documents d'un coup : un dossier par document.
  const rawTitles: unknown[] = Array.isArray(body.titles) ? body.titles : [body.title];
  const titles = [
    ...new Set(
      rawTitles
        .filter((t): t is string => typeof t === "string")
        .map((t) => t.trim().slice(0, 200))
        .filter(Boolean)
    ),
  ].slice(0, 20);
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) : "";
  const leadId = typeof body.lead_id === "string" && body.lead_id ? body.lead_id : null;
  let assignedTo = typeof body.assigned_to === "string" && body.assigned_to ? body.assigned_to : null;

  if (titles.length === 0) return NextResponse.json({ error: "Indiquez le document à récupérer" }, { status: 400 });

  // Un télépro crée ses propres dossiers : il en est l'interlocuteur.
  if (role === "telepro") assignedTo = userId;

  if (assignedTo) {
    const { data: person } = await adminClient
      .from("profiles")
      .select("id, deleted_at")
      .eq("id", assignedTo)
      .maybeSingle();
    if (!person || person.deleted_at)
      return NextResponse.json({ error: "Interlocuteur introuvable" }, { status: 400 });
  }

  if (leadId) {
    let q = adminClient.from("leads").select("id").eq("id", leadId);
    if (role === "telepro") q = q.eq("assigned_to", userId);
    const { data: lead } = await q.maybeSingle();
    if (!lead) return NextResponse.json({ error: "Client introuvable" }, { status: 400 });
  }

  const { data, error } = await adminClient
    .from("document_requests")
    .insert(
      titles.map((title) => ({ title, notes: notes || null, lead_id: leadId, assigned_to: assignedTo, created_by: userId }))
    )
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const created = await Promise.all((data ?? []).map((row) => reloadRequest(actor, row.id)));
  return NextResponse.json(created.filter(Boolean));
}
