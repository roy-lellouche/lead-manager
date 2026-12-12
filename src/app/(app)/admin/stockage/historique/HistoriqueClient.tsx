"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Flag,
  PackagePlus,
  PackageX,
  Search,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui-kit/PageHeader";
import { TEAMS } from "@/lib/equipe";
import {
  dayKey,
  KIND_LABELS,
  matchesDirection,
  productDisplayName,
  SOURCE_LABELS,
  totals,
  type DirectionFilter,
  type StockMovement,
} from "@/lib/stock-history";

export interface HistoryProduct {
  id: string;
  name: string;
  type: string | null;
  quantity: number;
}

type Period = "7" | "30" | "90" | "tout";

const INPUT =
  "px-3 py-2 text-sm border border-line rounded-[9px] bg-white text-ink focus:outline-none focus:ring-2 focus:ring-brand/40";

const teamName = (t: number | null) => (t ? TEAMS.find((x) => x.id === t)?.name ?? `Équipe ${t}` : null);

function timeParis(iso: string) {
  return new Date(iso).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });
}

function dayTitle(key: string) {
  const d = new Date(`${key}T12:00:00`);
  const label = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86400000).toISOString());
  if (key === today) return `Aujourd'hui · ${label}`;
  if (key === yesterday) return `Hier · ${label}`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function HistoriqueClient({
  movements,
  products,
  people,
  initialProductId,
  truncated,
}: {
  movements: StockMovement[];
  products: HistoryProduct[];
  people: Record<string, string>;
  initialProductId: string;
  truncated: boolean;
}) {
  const [productId, setProductId] = useState(initialProductId);
  const [direction, setDirection] = useState<DirectionFilter>("tous");
  const [period, setPeriod] = useState<Period>("30");
  const [search, setSearch] = useState("");
  const [hideInitial, setHideInitial] = useState(true);

  // Produits présents dans l'historique mais supprimés depuis.
  const deletedProducts = useMemo(() => {
    const live = new Set(products.map((p) => p.id));
    const map = new Map<string, string>();
    for (const m of movements) {
      if (m.product_id && !live.has(m.product_id) && !map.has(m.product_id)) {
        map.set(m.product_id, productDisplayName(m));
      }
    }
    return [...map.entries()];
  }, [movements, products]);

  const filtered = useMemo(() => {
    const since = period === "tout" ? null : Date.now() - Number(period) * 86400000;
    const term = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (productId && m.product_id !== productId) return false;
      if (!matchesDirection(m, direction)) return false;
      if (hideInitial && m.kind === "etat_initial" && !productId) return false;
      if (since && new Date(m.created_at).getTime() < since) return false;
      if (!term) return true;
      const hay = [
        m.product_name,
        m.product_type,
        m.reason,
        m.client_name,
        teamName(m.team),
        m.actor_id ? people[m.actor_id] : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(term);
    });
  }, [movements, productId, direction, period, search, hideInitial, people]);

  const sums = useMemo(() => totals(filtered), [filtered]);

  const groups = useMemo(() => {
    const map = new Map<string, StockMovement[]>();
    for (const m of filtered) {
      const k = dayKey(m.created_at);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(m);
    }
    return [...map.entries()];
  }, [filtered]);

  const selected = products.find((p) => p.id === productId);
  // Contrôle : la dernière quantité connue de l'historique doit égaler le stock actuel.
  const lastKnown = useMemo(() => {
    if (!productId) return null;
    return movements.find((m) => m.product_id === productId && m.qty_after != null) ?? null;
  }, [movements, productId]);
  const consistent = selected && lastKnown ? lastKnown.qty_after === selected.quantity : null;

  const exportCsv = () => {
    const header = ["Date", "Heure", "Produit", "Mouvement", "Quantité", "Stock avant", "Stock après", "Motif", "Client", "Équipe", "Origine", "Par"];
    const lines = filtered.map((m) =>
      [
        new Date(m.created_at).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" }),
        timeParis(m.created_at),
        productDisplayName(m),
        KIND_LABELS[m.kind],
        m.delta > 0 ? `+${m.delta}` : m.delta,
        m.qty_before ?? "",
        m.qty_after ?? "",
        m.reason ?? "",
        m.client_name ?? "",
        teamName(m.team) ?? "",
        SOURCE_LABELS[m.source],
        m.actor_id ? people[m.actor_id] ?? "" : "",
      ]
        .map(csvCell)
        .join(";")
    );
    const blob = new Blob(["﻿" + [header.join(";"), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `historique-stock-${dayKey(new Date().toISOString())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <Link href="/admin/stockage" className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="w-3.5 h-3.5" /> Stockage
          </Link>
        }
        title="Historique du stock"
        subtitle="Chaque entrée et sortie de matériel, avec la date, le motif, le chantier et la personne."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="w-4 h-4" /> Exporter (Excel)
          </Button>
        }
      />

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2">
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className={`${INPUT} max-w-full sm:w-72`}>
          <option value="">Tous les produits</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.type && p.type !== p.name ? `${p.type} — ${p.name}` : p.name} ({p.quantity} en stock)
            </option>
          ))}
          {deletedProducts.length > 0 && (
            <optgroup label="Produits supprimés">
              {deletedProducts.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <div className="inline-flex rounded-[9px] border border-line bg-white p-0.5">
          {(
            [
              ["tous", "Tout"],
              ["entrees", "Entrées"],
              ["sorties", "Sorties"],
            ] as [DirectionFilter, string][]
          ).map(([v, label]) => (
            <button
              key={v}
              onClick={() => setDirection(v)}
              className={`rounded-[7px] px-3 py-1.5 text-sm ${
                direction === v
                  ? v === "entrees"
                    ? "bg-emerald-600 text-white"
                    : v === "sorties"
                      ? "bg-red-600 text-white"
                      : "bg-ink text-white"
                  : "text-ink hover:bg-black/5"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={INPUT}>
          <option value="7">7 derniers jours</option>
          <option value="30">30 derniers jours</option>
          <option value="90">3 derniers mois</option>
          <option value="tout">Tout l&apos;historique</option>
        </select>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Client, équipe, motif, personne…"
            className={`${INPUT} w-full pl-8`}
          />
        </div>
        {!productId && (
          <label className="inline-flex items-center gap-1.5 text-xs text-subtle">
            <input type="checkbox" checked={!hideInitial} onChange={(e) => setHideInitial(!e.target.checked)} />
            Afficher l&apos;état de départ
          </label>
        )}
      </div>

      {/* Résumé */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {selected && (
          <div className="rounded-[14px] border border-line bg-white p-4 shadow-card">
            <p className="text-xs text-subtle">En stock maintenant</p>
            <p className="text-2xl font-bold text-ink">{selected.quantity}</p>
            {consistent === true && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> Historique cohérent
              </p>
            )}
            {consistent === false && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-700">
                <TriangleAlert className="w-3.5 h-3.5" /> Écart : l&apos;historique indique {lastKnown?.qty_after}
              </p>
            )}
          </div>
        )}
        <div className="rounded-[14px] border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs text-emerald-700">Entrées</p>
          <p className="text-2xl font-bold text-emerald-800">+{sums.entrees}</p>
        </div>
        <div className="rounded-[14px] border border-red-200 bg-red-50 p-4">
          <p className="text-xs text-red-700">Sorties</p>
          <p className="text-2xl font-bold text-red-800">−{sums.sorties}</p>
        </div>
        <div className="rounded-[14px] border border-line bg-white p-4 shadow-card">
          <p className="text-xs text-subtle">Mouvements</p>
          <p className="text-2xl font-bold text-ink">{filtered.length}</p>
        </div>
      </div>

      {/* Journal */}
      {groups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-white/60 p-10 text-center text-sm text-subtle">
          Aucun mouvement sur cette période avec ces filtres.
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map(([day, list]) => (
            <section key={day}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-subtle">{dayTitle(day)}</h3>
              <ul className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-white shadow-card">
                {list.map((m) => (
                  <MovementRow key={m.id} m={m} people={people} onPickProduct={setProductId} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {truncated && (
        <p className="text-center text-xs text-subtle">
          Seuls les mouvements les plus récents sont affichés. Filtrez par produit pour un historique précis.
        </p>
      )}
    </div>
  );
}

function MovementRow({
  m,
  people,
  onPickProduct,
}: {
  m: StockMovement;
  people: Record<string, string>;
  onPickProduct: (id: string) => void;
}) {
  const icon =
    m.kind === "etat_initial" ? (
      <Flag className="w-4 h-4" />
    ) : m.kind === "creation" ? (
      <PackagePlus className="w-4 h-4" />
    ) : m.kind === "suppression" ? (
      <PackageX className="w-4 h-4" />
    ) : m.delta > 0 ? (
      <ArrowDownLeft className="w-4 h-4" />
    ) : (
      <ArrowUpRight className="w-4 h-4" />
    );
  const tone =
    m.kind === "etat_initial"
      ? "bg-slate-100 text-slate-600"
      : m.delta > 0
        ? "bg-emerald-100 text-emerald-700"
        : m.delta < 0
          ? "bg-red-100 text-red-700"
          : "bg-slate-100 text-slate-600";
  const team = teamName(m.team);
  const who = m.actor_id ? people[m.actor_id] : null;

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <button
            type="button"
            onClick={() => m.product_id && onPickProduct(m.product_id)}
            className="font-semibold text-ink hover:text-brand hover:underline text-left"
            title="Voir l'historique de ce produit"
          >
            {productDisplayName(m)}
          </button>
          <span className="text-xs text-subtle">{KIND_LABELS[m.kind]}</span>
        </div>
        <p className="text-sm text-ink/80">
          {m.reason}
          {m.lead_id && (
            <>
              {" · "}
              <Link href={`/admin/leads/${m.lead_id}`} className="text-brand hover:underline">
                fiche client
              </Link>
            </>
          )}
        </p>
        <p className="mt-0.5 text-[11px] text-subtle">
          {timeParis(m.created_at)}
          {team ? ` · Équipe ${team}` : ""}
          {` · ${SOURCE_LABELS[m.source]}`}
          {who ? ` · par ${who}` : ""}
        </p>
      </div>
      <div className="shrink-0 text-right">
        {m.kind !== "etat_initial" && (
          <p className={`text-lg font-bold ${m.delta > 0 ? "text-emerald-700" : m.delta < 0 ? "text-red-700" : "text-ink"}`}>
            {m.delta > 0 ? `+${m.delta}` : m.delta < 0 ? `−${-m.delta}` : "0"}
          </p>
        )}
        {m.qty_before != null && m.qty_after != null ? (
          <p className="text-[11px] text-subtle whitespace-nowrap">
            {m.kind === "etat_initial" ? `${m.qty_after} en stock` : `stock ${m.qty_before} → ${m.qty_after}`}
          </p>
        ) : (
          <p className="text-[11px] text-subtle">stock non connu</p>
        )}
      </div>
    </li>
  );
}
