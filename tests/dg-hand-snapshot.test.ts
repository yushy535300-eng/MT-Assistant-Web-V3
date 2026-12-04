import { describe, expect, it } from "vitest";
import { updateDgHand } from "../lib/dg-hand-snapshot";

describe("DG hand identity", () => {
  const poker = '{"player":"A-7","banker":"2-3-7"}';
  const last = { ...updateDgHand(poker, "12", 6), shoe: "12", round: 6 };

  it("keeps the original hand number during the next betting countdown", () => {
    expect(updateDgHand(undefined, "12", 7, last)).toEqual({
      poker, pokerRound: 6, pokerShoe: "12",
    });
  });

  it("does not carry a hand into another shoe, over a skipped round, or after an explicit clear", () => {
    expect(updateDgHand(undefined, "13", 1, last)).toEqual({});
    expect(updateDgHand(undefined, "12", 8, last)).toEqual({});
    expect(updateDgHand("", "12", 7, last)).toEqual({});
  });
});
