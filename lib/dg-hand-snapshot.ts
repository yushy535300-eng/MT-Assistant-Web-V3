type DgHand = { poker?: string; pokerRound?: number; pokerShoe?: string };
type DgTableWithHand = DgHand & { shoe: string; round: number };

export function updateDgHand(
  poker: unknown,
  shoe: string,
  round: number,
  previous?: DgTableWithHand,
): DgHand {
  if (poker != null) {
    return typeof poker === "string" && poker.trim()
      ? { poker, pokerRound: round, pokerShoe: shoe }
      : {};
  }

  if (!previous?.poker || previous.shoe !== shoe) return {};
  const pokerShoe = previous.pokerShoe ?? previous.shoe;
  const pokerRound = previous.pokerRound ?? previous.round;
  if (pokerShoe !== shoe || round < pokerRound || round > pokerRound + 1) return {};

  return { poker: previous.poker, pokerRound, pokerShoe };
}
