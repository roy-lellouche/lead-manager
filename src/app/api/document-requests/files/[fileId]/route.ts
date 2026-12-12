import { NextRequest, NextResponse } from "next/server";
import { getDocumentRequestActor, loadAccessibleRequest, reloadRequest } from "@/lib/document-requests-server";

async function loadFile(fileId: string) {
  const actor = await getDocumentRequestActor();
  if (!actor) return { error: NextResponse.json({ error: "Non autorisé" }, { status: 401 }) } as const;
  const { data: file } = await actor.adminClient
    .from("document_request_files")
    .select("id, request_id, storage_path, file_name")
    .eq("id", fileId)
    .maybeSingle();
  if (!file) return { error: NextResponse.json({ error: "Fichier introuvable" }, { status: 404 }) } as const;
  const request = await loadAccessibleRequest(actor, file.request_id);
  if (!request) return { error: NextResponse.json({ error: "Accès refusé" }, { status: 403 }) } as const;
  return { actor, file, request } as const;
}

/** Ouvrir un document (lien signé valable 1 h). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  const res = await loadFile(fileId);
  if ("error" in res) return res.error;
  const { data, error } = await res.actor.adminClient.storage
    .from("documents")
    .createSignedUrl(res.file.storage_path, 3600);
  if (error || !data) return NextResponse.json({ error: error?.message ?? "Lien indisponible" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}

/** Retirer un document d'un dossier. Un dossier vidé repasse « à compléter ». */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  const res = await loadFile(fileId);
  if ("error" in res) return res.error;
  const { actor, file, request } = res;

  await actor.adminClient.storage.from("documents").remove([file.storage_path]);
  const { error } = await actor.adminClient.from("document_request_files").delete().eq("id", file.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const remaining = (request.files ?? []).filter((f) => f.id !== file.id).length;
  await actor.adminClient
    .from("document_requests")
    .update({
      updated_at: new Date().toISOString(),
      ...(remaining === 0 ? { status: "a_completer", completed_at: null, completed_by: null } : {}),
    })
    .eq("id", request.id);

  return NextResponse.json(await reloadRequest(actor, request.id));
}
