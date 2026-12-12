import { describe, expect, it } from "vitest";
import { dayKey, matchesDirection, productDisplayName, totals } from "./stock-history";

describe("historique du stockage", () => {
  it("filtre entrées / sorties", () => {
    expect(matchesDirection({ delta: 2, kind: "entree" }, "entrees")).toBe(true);
    expect(matchesDirection({ delta: -1, kind: "sortie" }, "entrees")).toBe(false);
    expect(matchesDirection({ delta: -1, kind: "sortie" }, "sorties")).toBe(true);
    expect(matchesDirection({ delta: 0, kind: "etat_initial" }, "tous")).toBe(true);
  });

  it("additionne les mouvements en ignorant l'état initial", () => {
    expect(
      totals([
        { delta: 0, kind: "etat_initial" },
        { delta: 5, kind: "entree" },
        { delta: -2, kind: "sortie" },
        { delta: -1, kind: "sortie" },
      ])
    ).toEqual({ entrees: 5, sorties: 3, net: 2 });
  });

  it("affiche le type quand il diffère du nom", () => {
    expect(productDisplayName({ product_name: "excellia 16 mono", product_type: "Atlantic" })).toBe(
      "Atlantic — excellia 16 mono"
    );
    expect(productDisplayName({ product_name: "domusa 9kw", product_type: "domusa 9kw" })).toBe("domusa 9kw");
  });

  it("regroupe par jour à l'heure de Paris", () => {
    expect(dayKey("2026-12-13T23:30:00Z")).toBe("2026-12-14");
  });
});
