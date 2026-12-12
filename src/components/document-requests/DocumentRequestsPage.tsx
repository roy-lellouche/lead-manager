import { redirect } from "next/navigation";
import { getDocumentRequestActor } from "@/lib/document-requests-server";
import { canSeeAllDocumentRequests, DOCUMENT_REQUEST_COLUMNS, type DocumentRequest } from "@/lib/document-requests";
import { DocumentRequestsClient, type RequestPerson } from "./DocumentRequestsClient";

/** Page « Documents à récupérer », partagée entre /admin et /telepro. */
export async function DocumentRequestsPage({ leadBasePath }: { leadBasePath: string }) {
  const actor = await getDocumentRequestActor();
  if (!actor) redirect("/login");
  const { userId, role, adminClient } = actor;
  const seeAll = canSeeAllDocumentRequests(role);

  let query = adminClient
    .from("document_requests")
    .select(DOCUMENT_REQUEST_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(500);
  if (!seeAll) query = query.or(`assigned_to.eq.${userId},created_by.eq.${userId}`);

  const [{ data: requests }, { data: profiles }] = await Promise.all([
    query,
    adminClient.from("profiles").select("id, full_name, email, role, deleted_at").order("full_name"),
  ]);

  const people: RequestPerson[] = (profiles || []).map((p) => ({
    id: p.id,
    name: p.full_name || p.email || "—",
    role: p.role?.toString().trim().toLowerCase() ?? "",
    active: !p.deleted_at,
  }));

  return (
    <DocumentRequestsClient
      initialRequests={(requests || []) as unknown as DocumentRequest[]}
      people={people}
      currentUserId={userId}
      canSeeAll={seeAll}
      leadBasePath={leadBasePath}
    />
  );
}
