/** Verified DG public lobby metadata, captured 2026-12-20. No session or wagering data.
 * EB04 was not present in the vendor catalogue. Keep the actual source order.
 */
export const DG_EB_TABLES = [
  ["PEBAC001", "EB01", "60108"],
  ["PEBAC002", "EB02", "60109"],
  ["PEBAC003", "EB03", "60110"],
  ["PEBAC004", "EB05", "60111"],
  ["PEBAC005", "EB06", "60112"],
  ["PEBAC006", "EB07", "60113"],
] as const;

/** Display metadata only; does not grant live status, eligibility or action permissions. */
export function dgEbDisplayName(tableId: unknown, observedName: unknown): string {
  const observed = typeof observedName === "string" ? observedName.trim() : "";
  if (observed && observed !== "—") return observed;
  const key = String(tableId ?? "").trim();
  return DG_EB_TABLES.find(row => row[2] === key)?.[1] ?? (observed || key || "—");
}

/** Exact matching for the read-only multi-table media list. */
export function isKnownDgEbTable(apiId: unknown, tableId: unknown): boolean {
  return DG_EB_TABLES.some(row => row[0] === String(apiId ?? "").trim().toUpperCase() && row[2] === String(tableId ?? "").trim());
}
