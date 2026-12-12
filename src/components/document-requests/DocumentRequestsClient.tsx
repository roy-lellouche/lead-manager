"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui-kit/PageHeader";
import { formatDateParis } from "@/lib/date";
import { canMarkComplete, DOCUMENT_REQUEST_MAX_BYTES, type DocumentRequest } from "@/lib/document-requests";

export interface RequestPerson {
  id: string;
  name: string;
  role: string;
  active: boolean;
}

interface LeadHit {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  city: string | null;
}

type StatusFilter = "a_completer" | "complet" | "tous";

const SUGGESTIONS = [
  "Avis d'imposition",
  "Taxe foncière",
  "Pièce d'identité",
  "RIB",
  "Justificatif de domicile",
  "Facture d'électricité",
  "Photos du logement",
];

const INPUT =
  "w-full px-3 py-2 text-sm border border-line rounded-[9px] bg-white text-ink focus:outline-none focus:ring-2 focus:ring-brand/40";

function leadName(lead: { first_name: string | null; last_name: string | null } | null | undefined) {
  if (!lead) return "";
  return [lead.first_name, lead.last_name].filter(Boolean).join(" ").trim() || "Client sans nom";
}

function formatSize(bytes: number | null) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}

async function readError(res: Response) {
  const body = await res.json().catch(() => null);
  return (body && typeof body.error === "string" && body.error) || `Erreur ${res.status}`;
}

export function DocumentRequestsClient({
  initialRequests,
  people,
  currentUserId,
  canSeeAll,
  leadBasePath,
}: {
  initialRequests: DocumentRequest[];
  people: RequestPerson[];
  currentUserId: string;
  canSeeAll: boolean;
  leadBasePath: string;
}) {
  const [requests, setRequests] = useState(initialRequests);
  const [status, setStatus] = useState<StatusFilter>("a_completer");
  const [search, setSearch] = useState("");
  const [personFilter, setPersonFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  // Interlocuteurs proposés : les télépros actifs d'abord, puis le reste de l'équipe.
  const interlocutors = useMemo(() => {
    const active = people.filter((p) => p.active && p.role !== "stockage");
    return [...active.filter((p) => p.role === "telepro"), ...active.filter((p) => p.role !== "telepro")];
  }, [people]);

  const counts = useMemo(
    () => ({
      a_completer: requests.filter((r) => r.status === "a_completer").length,
      complet: requests.filter((r) => r.status === "complet").length,
    }),
    [requests]
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (status !== "tous" && r.status !== status) return false;
      if (personFilter && r.assigned_to !== personFilter) return false;
      if (!term) return true;
      const hay = [r.title, r.notes, leadName(r.lead), r.lead?.phone, peopleById.get(r.assigned_to ?? "")?.name]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(term);
    });
  }, [requests, status, personFilter, search, peopleById]);

  const replace = (updated: DocumentRequest) =>
    setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Documents à récupérer"
        subtitle="Un dossier par document attendu : rouge tant qu'il manque, vert une fois validé complet."
        actions={
          <Button onClick={() => setShowForm(true)}>
            <Plus className="w-4 h-4" /> Nouveau dossier
          </Button>
        }
      />

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Fermer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <StatusTab active={status === "a_completer"} onClick={() => setStatus("a_completer")} tone="red">
          À compléter <span className="font-bold">{counts.a_completer}</span>
        </StatusTab>
        <StatusTab active={status === "complet"} onClick={() => setStatus("complet")} tone="green">
          Complets <span className="font-bold">{counts.complet}</span>
        </StatusTab>
        <StatusTab active={status === "tous"} onClick={() => setStatus("tous")} tone="neutral">
          Tous <span className="font-bold">{requests.length}</span>
        </StatusTab>
        <div className="relative ml-auto min-w-[200px] flex-1 sm:flex-none sm:w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Document, client, télépro…"
            className={`${INPUT} pl-8`}
          />
        </div>
        {canSeeAll && (
          <select value={personFilter} onChange={(e) => setPersonFilter(e.target.value)} className={`${INPUT} w-auto`}>
            <option value="">Tous les interlocuteurs</option>
            {interlocutors.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-white/60 p-10 text-center text-sm text-subtle">
          {requests.length === 0
            ? "Aucun dossier pour l'instant. Créez-en un avec « Nouveau dossier »."
            : "Aucun dossier ne correspond à ces filtres."}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              people={peopleById}
              interlocutors={interlocutors}
              canSeeAll={canSeeAll}
              canDelete={canSeeAll || r.created_by === currentUserId}
              leadBasePath={leadBasePath}
              onUpdated={replace}
              onDeleted={(id) => setRequests((prev) => prev.filter((x) => x.id !== id))}
              onError={setError}
            />
          ))}
        </div>
      )}

      {showForm && (
        <CreateForm
          interlocutors={interlocutors}
          canChooseInterlocutor={canSeeAll}
          onClose={() => setShowForm(false)}
          onCreated={(created) => {
            setRequests((prev) => [...created, ...prev]);
            setStatus("a_completer");
            setShowForm(false);
          }}
        />
      )}
    </div>
  );
}

function StatusTab({
  active,
  onClick,
  tone,
  children,
}: {
  active: boolean;
  onClick: () => void;
  tone: "red" | "green" | "neutral";
  children: React.ReactNode;
}) {
  const tones = {
    red: active ? "bg-red-600 text-white border-red-600" : "bg-white text-red-700 border-red-200 hover:bg-red-50",
    green: active
      ? "bg-emerald-600 text-white border-emerald-600"
      : "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50",
    neutral: active ? "bg-ink text-white border-ink" : "bg-white text-ink border-line hover:bg-black/5",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${tones[tone]}`}
    >
      {children}
    </button>
  );
}

function RequestCard({
  request,
  people,
  interlocutors,
  canSeeAll,
  canDelete,
  leadBasePath,
  onUpdated,
  onDeleted,
  onError,
}: {
  request: DocumentRequest;
  people: Map<string, RequestPerson>;
  interlocutors: RequestPerson[];
  canSeeAll: boolean;
  canDelete: boolean;
  leadBasePath: string;
  onUpdated: (r: DocumentRequest) => void;
  onDeleted: (id: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const complete = request.status === "complet";
  const files = request.files ?? [];
  const interlocutor = request.assigned_to ? people.get(request.assigned_to) : undefined;
  const completedBy = request.completed_by ? people.get(request.completed_by) : undefined;

  const upload = async (list: FileList | File[]) => {
    const all = Array.from(list);
    if (all.length === 0) return;
    onError(null);
    let latest: DocumentRequest | null = null;
    for (const file of all) {
      if (file.size > DOCUMENT_REQUEST_MAX_BYTES) {
        onError(`« ${file.name} » est trop lourd (4,5 Mo maximum).`);
        continue;
      }
      setUploading(file.name);
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/document-requests/${request.id}/files`, { method: "POST", body: form });
      if (!res.ok) {
        onError(`« ${file.name} » : ${await readError(res)}`);
        continue;
      }
      latest = await res.json();
      if (latest) onUpdated(latest);
    }
    setUploading(null);
  };

  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    onError(null);
    const res = await fetch(`/api/document-requests/${request.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) return onError(await readError(res));
    onUpdated(await res.json());
  };

  const removeFile = async (fileId: string, name: string) => {
    if (!confirm(`Retirer « ${name} » du dossier ?`)) return;
    setBusy(true);
    const res = await fetch(`/api/document-requests/files/${fileId}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return onError(await readError(res));
    onUpdated(await res.json());
  };

  const removeRequest = async () => {
    if (!confirm(`Supprimer le dossier « ${request.title} » et ses documents ?`)) return;
    setBusy(true);
    const res = await fetch(`/api/document-requests/${request.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return onError(await readError(res));
    onDeleted(request.id);
  };

  const palette = complete
    ? { card: "border-emerald-300 bg-emerald-50/60", icon: "text-emerald-600", badge: "bg-emerald-600 text-white" }
    : { card: "border-red-300 bg-red-50/60", icon: "text-red-600", badge: "bg-red-600 text-white" };

  return (
    <div
      className={`relative flex flex-col rounded-xl border-2 p-4 shadow-card transition-all ${palette.card} ${
        dragging ? "ring-4 ring-brand/40 scale-[1.01]" : ""
      }`}
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        dragDepth.current -= 1;
        if (dragDepth.current <= 0) {
          dragDepth.current = 0;
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (e.dataTransfer.files?.length) upload(e.dataTransfer.files);
      }}
    >
      <div className="flex items-start gap-3">
        {dragging ? (
          <FolderOpen className={`w-9 h-9 shrink-0 ${palette.icon}`} />
        ) : (
          <Folder className={`w-9 h-9 shrink-0 ${palette.icon}`} fill="currentColor" fillOpacity={0.15} />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold text-ink leading-tight break-words">{request.title}</h3>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${palette.badge}`}>
              {complete ? "Complet" : "À compléter"}
            </span>
          </div>
          {request.lead && (
            <Link
              href={`${leadBasePath}/${request.lead.id}`}
              className="mt-0.5 block text-sm text-brand hover:underline truncate"
            >
              {leadName(request.lead)}
              {request.lead.phone ? ` · ${request.lead.phone}` : ""}
            </Link>
          )}
          <div className="mt-1 flex items-center gap-1.5 text-xs text-subtle">
            <User className="w-3.5 h-3.5" />
            {canSeeAll ? (
              <select
                value={request.assigned_to ?? ""}
                disabled={busy}
                onChange={(e) => patch({ assigned_to: e.target.value || null })}
                className="bg-transparent border-0 p-0 text-xs text-ink focus:outline-none focus:ring-0 cursor-pointer"
                aria-label="Interlocuteur"
              >
                <option value="">Aucun interlocuteur</option>
                {interlocutors.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                {interlocutor && !interlocutors.some((p) => p.id === interlocutor.id) && (
                  <option value={interlocutor.id}>{interlocutor.name}</option>
                )}
              </select>
            ) : (
              <span>{interlocutor?.name ?? "Aucun interlocuteur"}</span>
            )}
            <span>· créé le {formatDateParis(request.created_at)}</span>
          </div>
          {request.notes && <p className="mt-1.5 text-xs text-ink/80 whitespace-pre-line">{request.notes}</p>}
        </div>
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={`mt-3 flex flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-3 py-4 text-sm transition-colors ${
          dragging
            ? "border-brand bg-white text-brand"
            : complete
              ? "border-emerald-300 bg-white/70 text-emerald-700 hover:bg-white"
              : "border-red-300 bg-white/70 text-red-700 hover:bg-white"
        }`}
      >
        {uploading ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="truncate max-w-full">Envoi de {uploading}…</span>
          </>
        ) : (
          <>
            <Upload className="w-5 h-5" />
            <span>Glissez le document ici ou cliquez pour l&apos;ajouter</span>
            <span className="text-[11px] opacity-70">PDF ou image · 4,5 Mo max par fichier</span>
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) upload(e.target.files);
          e.target.value = "";
        }}
      />

      {files.length > 0 && (
        <ul className="mt-3 space-y-1">
          {files
            .slice()
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
            .map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-md bg-white/80 px-2 py-1.5 text-sm">
                <FileText className="w-4 h-4 shrink-0 text-subtle" />
                <a
                  href={`/api/document-requests/files/${f.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-ink hover:text-brand hover:underline"
                  title={f.file_name}
                >
                  {f.file_name}
                </a>
                <span className="shrink-0 text-[11px] text-subtle">{formatSize(f.size_bytes)}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => removeFile(f.id, f.file_name)}
                  className="shrink-0 rounded p-0.5 text-subtle hover:bg-red-50 hover:text-red-600"
                  aria-label={`Retirer ${f.file_name}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
        </ul>
      )}

      <div className="mt-auto flex items-center gap-2 pt-3">
        {complete ? (
          <>
            <span className="flex-1 text-xs text-emerald-700">
              <CheckCircle2 className="inline w-3.5 h-3.5 mr-1 -mt-0.5" />
              Validé le {formatDateParis(request.completed_at)}
              {completedBy ? ` par ${completedBy.name}` : ""}
            </span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => patch({ status: "a_completer" })}>
              <RotateCcw className="w-3.5 h-3.5" /> Rouvrir
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            disabled={busy || !canMarkComplete(request)}
            onClick={() => patch({ status: "complet" })}
            className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-600/40"
            title={canMarkComplete(request) ? "" : "Glissez d'abord le document dans le dossier"}
          >
            <CheckCircle2 className="w-4 h-4" /> Marquer complet
          </Button>
        )}
        {canDelete && (
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={busy}
            onClick={removeRequest}
            aria-label="Supprimer le dossier"
            className="text-subtle hover:text-red-600"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

function CreateForm({
  interlocutors,
  canChooseInterlocutor,
  onClose,
  onCreated,
}: {
  interlocutors: RequestPerson[];
  canChooseInterlocutor: boolean;
  onClose: () => void;
  onCreated: (r: DocumentRequest[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [lead, setLead] = useState<LeadHit | null>(null);
  const [leadQuery, setLeadQuery] = useState("");
  const [hits, setHits] = useState<LeadHit[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = leadQuery.trim();
    if (lead || q.length < 2) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal }).catch(() => null);
      if (!res?.ok) return;
      const body = await res.json().catch(() => null);
      setHits((body?.leads as LeadHit[]) ?? []);
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [leadQuery, lead]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const titles = [...selected, ...title.split(/[;\n]/).map((t) => t.trim())].filter(Boolean);
    if (titles.length === 0) return setError("Cochez ou indiquez au moins un document à récupérer.");
    setSaving(true);
    setError(null);
    const res = await fetch("/api/document-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        titles,
        notes,
        lead_id: lead?.id ?? null,
        assigned_to: canChooseInterlocutor ? assignedTo || null : undefined,
      }),
    });
    setSaving(false);
    if (!res.ok) return setError(await readError(res));
    onCreated(await res.json());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">Nouveau dossier à compléter</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 rounded hover:bg-black/5">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">
            Documents à récupérer * <span className="font-normal text-subtle">(plusieurs choix possibles)</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((s) => {
              const on = selected.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSelected((prev) => (on ? prev.filter((x) => x !== s) : [...prev, s]))}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    on ? "border-red-600 bg-red-600 text-white" : "border-line text-ink hover:bg-black/5"
                  }`}
                >
                  {on ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  {s}
                </button>
              );
            })}
          </div>
          <label htmlFor="dr-title" className="mt-3 mb-1 block text-xs text-subtle">
            Autre document (séparez par « ; » pour en mettre plusieurs)
          </label>
          <input
            id="dr-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex. Attestation CAF ; Acte de propriété"
            className={INPUT}
          />
          {(selected.length > 0 || title.trim()) && (
            <p className="mt-2 text-xs text-subtle">
              {(() => {
                const n = selected.length + title.split(";").filter((t) => t.trim()).length;
                return n > 1 ? `${n} dossiers seront créés (un par document).` : "1 dossier sera créé.";
              })()}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="dr-lead" className="mb-1 block text-sm font-medium text-ink">
            Client concerné
          </label>
          {lead ? (
            <div className="flex items-center justify-between rounded-[9px] border border-line bg-black/[0.02] px-3 py-2 text-sm">
              <span className="truncate">
                {leadName(lead)}
                {lead.phone ? ` · ${lead.phone}` : ""}
                {lead.city ? ` · ${lead.city}` : ""}
              </span>
              <button type="button" onClick={() => setLead(null)} className="text-subtle hover:text-ink">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="relative">
              <input
                id="dr-lead"
                value={leadQuery}
                onChange={(e) => setLeadQuery(e.target.value)}
                placeholder="Nom ou téléphone du client (facultatif)"
                className={INPUT}
                autoComplete="off"
              />
              {hits.length > 0 && (
                <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-line bg-white shadow-lg">
                  {hits.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setLead(h);
                          setLeadQuery("");
                        }}
                        className="block w-full px-3 py-2 text-left text-sm hover:bg-black/5"
                      >
                        {leadName(h)}
                        <span className="text-subtle">
                          {h.phone ? ` · ${h.phone}` : ""}
                          {h.city ? ` · ${h.city}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {canChooseInterlocutor && (
          <div>
            <label htmlFor="dr-person" className="mb-1 block text-sm font-medium text-ink">
              Interlocuteur (télépro)
            </label>
            <select id="dr-person" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className={INPUT}>
              <option value="">— Choisir —</option>
              {interlocutors.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.role !== "telepro" ? ` (${p.role})` : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="dr-notes" className="mb-1 block text-sm font-medium text-ink">
            Note
          </label>
          <textarea
            id="dr-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Précisions (année, recto-verso…)"
            className={INPUT}
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Folder className="w-4 h-4" />}
            {selected.length + title.split(";").filter((t) => t.trim()).length > 1 ? "Créer les dossiers" : "Créer le dossier"}
          </Button>
        </div>
      </form>
    </div>
  );
}
