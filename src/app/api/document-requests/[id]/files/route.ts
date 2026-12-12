import { NextRequest, NextResponse } from "next/server";
import {
  DOCUMENT_REQUEST_ACCEPTED_TYPES,
  DOCUMENT_REQUEST_MAX_BYTES,
  safeFileName,
} from "@/lib/document-requests";
import { getDocumentRequestActor, loadAccessibleRequest, reloadRequest } from "@/lib/document-requests-server";

/** Glisser un document dans un dossier (un fichier par envoi). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getDocumentRequestActor();
  if (!actor) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const { id } = await params;
  const request = await loadAccessibleRequest(actor, id);
  if (!request) return NextResponse.json({ error: "Dossier introuvable" }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Fichier manquant" }, { status: 400 });

  const lower = file.name.toLowerCase();
  const typeOk =
    DOCUMENT_REQUEST_ACCEPTED_TYPES.includes(file.type) || /\.(pdf|jpe?g|png|webp|heic|heif)$/.test(lower);
  if (!typeOk) return NextResponse.json({ error: "Format accepté : PDF ou image" }, { status: 400 });
  if (file.size > DOCUMENT_REQUEST_MAX_BYTES)
    return NextResponse.json({ error: "Fichier trop lourd (4,5 Mo maximum)" }, { status: 400 });

  const path = `demandes/${id}/${Date.now()}_${safeFileName(file.name)}`;
  const { error: upErr } = await actor.adminClient.storage
    .from("documents")
    .upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

  const { error } = await actor.adminClient.from("document_request_files").insert({
    request_id: id,
    storage_path: path,
    file_name: file.name.slice(0, 255),
    mime_type: file.type || null,
    size_bytes: file.size,
    uploaded_by: actor.userId,
  });
  if (error) {
    await actor.adminClient.storage.from("documents").remove([path]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await actor.adminClient
    .from("document_requests")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", id);

  return NextResponse.json(await reloadRequest(actor, id));
}
