import type { SupabaseClient } from "@supabase/supabase-js";
import { sendMail } from "@/lib/mailer";
import { formatFullDateTimeParis } from "@/lib/date";
import {
  SAV_PROGRESS_LABELS,
  SAV_RESOLVER_LABELS,
  SAV_STATUS_LABELS,
  type SavComment,
  type SavRequest,
} from "@/lib/sav";

/** Destinataires du récapitulatif envoyé à chaque mise à jour d'un SAV (RS + ENR). */
export const SAV_NOTIFY_EMAILS_DEFAULT = ["contact@enrexpert.fr", "Sav@rsecologie.fr"];

function recipients(): string {
  const fromEnv = process.env.SAV_NOTIFY_EMAILS?.split(/[,;\s]+/).filter(Boolean);
  return (fromEnv?.length ? fromEnv : SAV_NOTIFY_EMAILS_DEFAULT).join(", ");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function statusLabel(sav: SavRequest): string {
  if (sav.status === "resolu" && sav.resolved_by) return `Résolu par ${SAV_RESOLVER_LABELS[sav.resolved_by]}`;
  if (sav.status === "a_reprogrammer" && sav.rescheduled_at)
    return `${SAV_STATUS_LABELS[sav.status]} (${formatFullDateTimeParis(sav.rescheduled_at)})`;
  return SAV_STATUS_LABELS[sav.status];
}

function commentLines(c: SavComment): string[] {
  const head = `${formatFullDateTimeParis(c.created_at)} – ${c.author_name ?? "—"}`;
  const parts = [head];
  if (c.called_at) parts.push(`Eu au téléphone le ${formatFullDateTimeParis(c.called_at).replace(" ", " à ")}`);
  if (c.progress) parts.push(`Avancement : ${SAV_PROGRESS_LABELS[c.progress]}`);
  if (c.body) parts.push(c.body);
  return parts;
}

/**
 * Envoie le récapitulatif complet d'un SAV après une mise à jour.
 * Ne lève jamais d'exception : un échec d'envoi est journalisé sans bloquer l'action.
 */
export async function notifySavUpdate(
  admin: SupabaseClient,
  savId: string,
  opts: { event: string; actorId?: string | null; appOrigin?: string }
): Promise<void> {
  try {
    const [{ data: sav }, { data: comments }, actor] = await Promise.all([
      admin.from("sav_requests").select("*").eq("id", savId).single(),
      admin.from("sav_comments").select("*").eq("sav_id", savId).order("created_at", { ascending: false }),
      opts.actorId
        ? admin.from("profiles").select("full_name, email").eq("id", opts.actorId).single()
        : Promise.resolve({ data: null }),
    ]);
    if (!sav) return;
    const s = sav as SavRequest;
    const list = (comments ?? []) as SavComment[];
    const actorName = actor.data?.full_name || actor.data?.email || (opts.actorId ? null : "Formulaire client");
    const link = opts.appOrigin ? `${opts.appOrigin}/admin/sav` : null;

    const fields: [string, string][] = [
      ["Client", s.name],
      ["Téléphone", s.phone],
      ["Email", s.email ?? "—"],
      ["Adresse", s.address],
      ["Type de problème", s.problem_type],
      ["Description", s.description],
      ["Statut", statusLabel(s)],
      ["Reçu le", `${formatFullDateTimeParis(s.created_at)} (${s.source === "client" ? "formulaire client" : "saisie interne"})`],
      ["Photos", String(s.photos?.length ?? 0)],
    ];

    const text = [
      `Mise à jour SAV : ${opts.event}`,
      actorName ? `Par : ${actorName}` : null,
      `Le ${formatFullDateTimeParis(new Date().toISOString())}`,
      "",
      ...fields.map(([k, v]) => `${k} : ${v}`),
      "",
      `Suivi & commentaires (${list.length}) :`,
      ...(list.length ? list.flatMap((c) => [...commentLines(c).map((l) => `  ${l}`), ""]) : ["  Aucun commentaire."]),
      link ? `Voir dans le CRM : ${link}` : null,
    ]
      .filter((l) => l !== null)
      .join("\n");

    const html = `
      <p style="font-size:15px"><strong>Mise à jour SAV :</strong> ${escapeHtml(opts.event)}</p>
      <p style="color:#666;margin-top:-8px">${actorName ? `Par ${escapeHtml(actorName)} – ` : ""}le ${escapeHtml(
        formatFullDateTimeParis(new Date().toISOString())
      )}</p>
      <table cellpadding="4" style="border-collapse:collapse">${fields
        .map(
          ([k, v]) =>
            `<tr><td style="color:#666;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="white-space:pre-wrap">${escapeHtml(v)}</td></tr>`
        )
        .join("")}</table>
      <h3 style="margin-top:20px">Suivi & commentaires (${list.length})</h3>
      ${
        list.length
          ? list
              .map((c) => {
                const [head, ...rest] = commentLines(c);
                return `<div style="border-left:3px solid #1f4fd1;padding:4px 10px;margin:8px 0">
                  <div style="color:#666;font-size:12px">${escapeHtml(head)}</div>
                  ${rest.map((l) => `<div style="white-space:pre-wrap">${escapeHtml(l)}</div>`).join("")}
                </div>`;
              })
              .join("")
          : "<p>Aucun commentaire.</p>"
      }
      ${link ? `<p><a href="${escapeHtml(link)}">Voir dans le CRM</a></p>` : ""}`;

    const result = await sendMail({
      to: recipients(),
      subject: `SAV ${s.name} – ${opts.event}`,
      text,
      html,
    });
    if (!result.sent) console.error("[sav] récapitulatif non envoyé :", result.error);
  } catch (e) {
    console.error("[sav] récapitulatif non envoyé :", e);
  }
}
