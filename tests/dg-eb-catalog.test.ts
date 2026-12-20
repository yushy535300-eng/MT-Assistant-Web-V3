import { describe, expect, it } from "vitest";
import { DG_EB_TABLES, dgEbDisplayName, isKnownDgEbTable } from "../lib/dg-eb-catalog";

describe("verified DG EB display catalogue", () => {
  it("has exactly the six official table names, not EB04", () => {
    expect(DG_EB_TABLES.map(row => row[1])).toEqual(["EB01","EB02","EB03","EB05","EB06","EB07"]);
    expect(new Set(DG_EB_TABLES.map(row => row[2])).size).toBe(6);
    expect(new Set(DG_EB_TABLES.map(row => row[0])).size).toBe(6);
  });
  it("matches only exact source table ID and identifier pairs", () => {
    for (const [code, name, id] of DG_EB_TABLES) {
      expect(isKnownDgEbTable(code, Number(id))).toBe(true);
      expect(dgEbDisplayName(id, "")).toBe(name);
      expect(dgEbDisplayName(id, "官方現用名稱")).toBe("官方現用名稱");
    }
    expect(isKnownDgEbTable("PEBAC004", "60108")).toBe(false);
    expect(isKnownDgEbTable("PEBAC007", "60114")).toBe(false);
    expect(dgEbDisplayName("60114", "")).toBe("60114");
  });
});
