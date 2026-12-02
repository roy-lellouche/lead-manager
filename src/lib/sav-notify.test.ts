import { describe, expect, it, vi } from "vitest";

const sendMail = vi.fn(async (_opts: { to: string; subject: string; text: string; html?: string }) => ({ sent: true }));
vi.mock("@/lib/mailer", () => ({ sendMail: (o: Parameters<typeof sendMail>[0]) => sendMail(o) }));

import { notifySavUpdate } from "./sav-notify";

const sav = {
  id: "s1",
  name: "Mme <Dupont>",
  phone: "0601020304",
  email: null,
  address: "1 rue de Paris",
  problem_type: "Fuite",
  description: "Fuite sous la PAC",
  photos: ["a.jpg"],
  status: "resolu",
  resolved_by: "enr",
  rescheduled_at: null,
  source: "client",
  created_at: "2026-12-01T09:00:00Z",
};
const comments = [
  { id: "c1", sav_id: "s1", author_name: "Jeremy", body: "Joint changé", called_at: "2026-12-01T13:30:00Z", progress: "regle", created_at: "2026-12-01T14:00:00Z" },
];

function fakeAdmin() {
  const table = (name: string) => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.order = async () => ({ data: name === "sav_comments" ? comments : [] });
    q.single = async () => ({ data: name === "sav_requests" ? sav : { full_name: "Jeremy", email: null } });
    return q;
  };
  return { from: table } as never;
}

describe("notifySavUpdate", () => {
  it("envoie le récapitulatif aux deux adresses SAV", async () => {
    await notifySavUpdate(fakeAdmin(), "s1", { event: "Statut changé : Résolu par ENR", actorId: "u1", appOrigin: "https://crm.test" });
    expect(sendMail).toHaveBeenCalledOnce();
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe("contact@enrexpert.fr, Sav@rsecologie.fr");
    expect(mail.subject).toContain("Mme <Dupont>");
    expect(mail.text).toContain("Statut : Résolu par ENR");
    expect(mail.text).toContain("Eu au téléphone le 01/12/2026 à 14:30");
    expect(mail.text).toContain("Avancement : Réglé");
    expect(mail.text).toContain("Par : Jeremy");
    expect(mail.html).toContain("Mme &lt;Dupont&gt;");
    expect(mail.html).toContain("https://crm.test/admin/sav");
  });
});
