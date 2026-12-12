import { describe, expect, it } from "vitest";
import { canAccessDocumentRequest, canMarkComplete, safeFileName } from "./document-requests";

describe("documents à récupérer", () => {
  const req = { assigned_to: "tp1", created_by: "sec1" };

  it("admin et secrétaire voient tout, le télépro seulement ses dossiers", () => {
    expect(canAccessDocumentRequest(req, "x", "admin")).toBe(true);
    expect(canAccessDocumentRequest(req, "x", "secretaire")).toBe(true);
    expect(canAccessDocumentRequest(req, "tp1", "telepro")).toBe(true);
    expect(canAccessDocumentRequest(req, "tp2", "telepro")).toBe(false);
    expect(canAccessDocumentRequest(req, "tp1", "stockage")).toBe(false);
  });

  it("un dossier vide ne peut pas être marqué complet", () => {
    expect(canMarkComplete({ files: [] })).toBe(false);
    expect(canMarkComplete({ files: undefined })).toBe(false);
    expect(
      canMarkComplete({
        files: [{ id: "f", request_id: "r", storage_path: "p", file_name: "a.pdf", mime_type: null, size_bytes: 1, uploaded_by: null, created_at: "" }],
      })
    ).toBe(true);
  });

  it("nettoie les noms de fichiers", () => {
    expect(safeFileName("Avis d'impôt 2026 (1).pdf")).toBe("Avis_d_impot_2026_1_.pdf");
    expect(safeFileName("###")).toBe("_");
  });
});
