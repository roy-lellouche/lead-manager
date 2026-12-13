import { describe, expect, it } from "vitest";
import { mondayOf, parseTeamInstallationInput, planningWeekStart, stockDeltas, toIsoDate } from "./equipe";

const P1 = "11111111-1111-1111-1111-111111111111";
const P2 = "22222222-2222-2222-2222-222222222222";

describe("stockDeltas", () => {
  it("retire du stock à la création « pris du stock »", () => {
    expect([...stockDeltas(null, { product_id: P1, quantity: 2, stock_status: "stock" })]).toEqual([[P1, -2]]);
  });

  it("ne touche pas au stock pour « à commander » ou « commandé »", () => {
    expect(stockDeltas(null, { product_id: P1, quantity: 1, stock_status: "a_commander" }).size).toBe(0);
    expect(stockDeltas(null, { product_id: P1, quantity: 1, stock_status: "commande" }).size).toBe(0);
  });

  it("rend le stock à la suppression", () => {
    expect([...stockDeltas({ product_id: P1, quantity: 1, stock_status: "stock" }, null)]).toEqual([[P1, 1]]);
  });

  it("gère un changement de produit et de quantité", () => {
    const d = stockDeltas(
      { product_id: P1, quantity: 1, stock_status: "stock" },
      { product_id: P2, quantity: 2, stock_status: "stock" }
    );
    expect(d.get(P1)).toBe(1);
    expect(d.get(P2)).toBe(-2);
  });

  it("aucune variation si rien ne change", () => {
    const r = { product_id: P1, quantity: 1, stock_status: "stock" as const };
    expect(stockDeltas(r, r).size).toBe(0);
  });

  it("passer de « commandé » à « pris du stock » retire du stock", () => {
    const d = stockDeltas(
      { product_id: P1, quantity: 1, stock_status: "commande" },
      { product_id: P1, quantity: 1, stock_status: "stock" }
    );
    expect(d.get(P1)).toBe(-1);
  });
});

describe("parseTeamInstallationInput", () => {
  const base = { team: 1, install_date: "2026-12-01", client_name: "Dupont", product_id: P1, quantity: 1, stock_status: "stock" };

  it("accepte une saisie valide", () => {
    expect("value" in parseTeamInstallationInput(base)).toBe(true);
  });

  it("refuse une équipe inconnue ou un client vide", () => {
    expect("error" in parseTeamInstallationInput({ ...base, team: 7 })).toBe(true);
    expect("error" in parseTeamInstallationInput({ ...base, client_name: "  " })).toBe(true);
  });

  it("exige un produit du stock pour « pris du stock »", () => {
    expect("error" in parseTeamInstallationInput({ ...base, product_id: null })).toBe(true);
    expect(
      "value" in parseTeamInstallationInput({ ...base, product_id: null, product_label: "PAC X", stock_status: "a_commander" })
    ).toBe(true);
  });
});

describe("mondayOf", () => {
  it("renvoie le lundi de la semaine", () => {
    expect(toIsoDate(mondayOf(new Date(2026, 10, 28)))).toBe("2026-11-23"); // samedi
    expect(toIsoDate(mondayOf(new Date(2026, 10, 29)))).toBe("2026-11-23"); // dimanche
    expect(toIsoDate(mondayOf(new Date(2026, 10, 23)))).toBe("2026-11-23"); // lundi
  });
});

describe("toWinAnsi", () => {
  it("garde les accents français et simplifie le reste", async () => {
    const { toWinAnsi } = await import("./equipe-pdf");
    expect(toWinAnsi("Équipe à côté — œuvre")).toBe("Équipe à côté - œuvre");
    expect(toWinAnsi("Nguyễn 😀")).toBe("Nguyen ");
  });
});

describe("kilométrage", () => {
  it("ordonne la tournée par heure de RDV, sans heure en dernier", async () => {
    const { compareInstallations } = await import("./equipe");
    const list = [
      { id: "c", start_time: null, created_at: "2026-01-01T00:00:00Z" },
      { id: "b", start_time: "14:00", created_at: "2026-01-02T00:00:00Z" },
      { id: "a", start_time: "08:30", created_at: "2026-01-03T00:00:00Z" },
    ];
    expect(list.sort(compareInstallations).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("estime une boucle Cormeilles → Paris → Cormeilles", async () => {
    const { DEPOT, estimateRoute } = await import("./equipe");
    const paris = { lat: 48.8566, lng: 2.3522 };
    const { km } = estimateRoute([DEPOT, paris, DEPOT]);
    expect(km).toBeGreaterThan(35);
    expect(km).toBeLessThan(55);
  });

  it("valide l'heure du RDV", () => {
    const base = { team: 1, install_date: "2026-12-01", client_name: "X", product_label: "PAC", stock_status: "a_commander" };
    const ok = parseTeamInstallationInput({ ...base, start_time: "8:30" });
    expect("error" in ok).toBe(true);
    const ok2 = parseTeamInstallationInput({ ...base, start_time: "08:30" });
    expect("value" in ok2 && ok2.value.start_time).toBe("08:30");
  });
});

describe("planningWeekStart", () => {
  it("bascule sur la semaine suivante dès le dimanche", () => {
    expect(toIsoDate(planningWeekStart(new Date(2026, 10, 28, 23, 59)))).toBe("2026-11-23"); // samedi
    expect(toIsoDate(planningWeekStart(new Date(2026, 10, 29, 0, 1)))).toBe("2026-11-30"); // dimanche matin
    expect(toIsoDate(planningWeekStart(new Date(2026, 10, 29, 22)))).toBe("2026-11-30"); // dimanche soir
    expect(toIsoDate(planningWeekStart(new Date(2026, 10, 30)))).toBe("2026-11-30"); // lundi
  });
});
