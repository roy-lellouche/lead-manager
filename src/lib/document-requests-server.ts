import { getTaskActor } from "@/lib/tasks-server";
import { canAccessDocumentRequest, DOCUMENT_REQUEST_COLUMNS, type DocumentRequest } from "@/lib/document-requests";

/** Utilisateur connecté autorisé à l'onglet « Documents à récupérer » (admin, secrétaire, télépro). */
export async function getDocumentRequestActor() {
  const actor = await getTaskActor();
  if (!actor || !actor.role || !["admin", "secretaire", "telepro"].includes(actor.role)) return null;
  return actor;
}

type Actor = NonNullable<Awaited<ReturnType<typeof getDocumentRequestActor>>>;

/** Charge un dossier et vérifie que l'utilisateur y a accès. */
export async function loadAccessibleRequest(actor: Actor, id: string): Promise<DocumentRequest | null> {
  const { data } = await actor.adminClient
    .from("document_requests")
    .select(DOCUMENT_REQUEST_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  const request = data as unknown as DocumentRequest | null;
  if (!request || !canAccessDocumentRequest(request, actor.userId, actor.role)) return null;
  return request;
}

export async function reloadRequest(actor: Actor, id: string): Promise<DocumentRequest | null> {
  const { data } = await actor.adminClient
    .from("document_requests")
    .select(DOCUMENT_REQUEST_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  return data as unknown as DocumentRequest | null;
}
