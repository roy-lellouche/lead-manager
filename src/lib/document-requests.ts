import type { UserRole } from "@/lib/types";

/** Onglet « Documents à récupérer » : un dossier par document attendu. */
export type DocumentRequestStatus = "a_completer" | "complet";

export interface DocumentRequestFile {
  id: string;
  request_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  uploaded_by: string | null;
  created_at: string;
}

export interface DocumentRequest {
  id: string;
  title: string;
  notes: string | null;
  lead_id: string | null;
  assigned_to: string | null;
  status: DocumentRequestStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  completed_by: string | null;
  lead?: { id: string; first_name: string | null; last_name: string | null; phone: string | null } | null;
  files?: DocumentRequestFile[];
}

export const DOCUMENT_REQUEST_COLUMNS =
  "id, title, notes, lead_id, assigned_to, status, created_by, created_at, updated_at, completed_at, completed_by, " +
  "lead:leads(id, first_name, last_name, phone), " +
  "files:document_request_files(id, request_id, storage_path, file_name, mime_type, size_bytes, uploaded_by, created_at)";

export const DOCUMENT_REQUEST_ACCEPTED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

/** Limite de corps de requête des fonctions Vercel (4,5 Mo) : un fichier par envoi. */
export const DOCUMENT_REQUEST_MAX_BYTES = 4.5 * 1024 * 1024;

/** Admin et secrétaire voient tous les dossiers ; les autres, ceux qu'ils suivent ou ont créés. */
export function canSeeAllDocumentRequests(role: UserRole | undefined): boolean {
  return role === "admin" || role === "secretaire";
}

export function canAccessDocumentRequest(
  request: Pick<DocumentRequest, "assigned_to" | "created_by">,
  userId: string,
  role: UserRole | undefined
): boolean {
  if (role !== "admin" && role !== "secretaire" && role !== "telepro") return false;
  return canSeeAllDocumentRequests(role) || request.assigned_to === userId || request.created_by === userId;
}

/** Nom de fichier sûr pour le stockage (accents, espaces, caractères spéciaux). */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(-120);
  return cleaned || "document";
}

/** Un dossier ne peut être déclaré complet que s'il contient au moins un document. */
export function canMarkComplete(request: Pick<DocumentRequest, "files">): boolean {
  return (request.files?.length ?? 0) > 0;
}
