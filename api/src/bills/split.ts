export interface Weight {
  personId: string;
  weight: number;
}

export interface Portion {
  personId: string;
  cents: number;
  extraCent: boolean;
}

export type ExtraCents = Map<string, number>;

export function splitCents(total: number, weights: Weight[], extras: ExtraCents, credit = false): Portion[] {
  const sum = weights.reduce((acc, { weight }) => acc + weight, 0);
  if (sum === 0) return weights.map(({ personId }) => ({ personId, cents: 0, extraCent: false }));

  const shares = weights.map(({ personId, weight }) => {
    const product = BigInt(total) * BigInt(weight);
    return { personId, cents: Number(product / BigInt(sum)), rest: Number(product % BigInt(sum)) };
  });
  const leftover = total - shares.reduce((acc, { cents }) => acc + cents, 0);
  const direction = credit ? -1 : 1;
  const extrasOf = (personId: string) => extras.get(personId) ?? 0;
  const lucky = new Set(
    [...shares]
      .sort((a, b) => b.rest - a.rest || direction * (extrasOf(a.personId) - extrasOf(b.personId)))
      .slice(0, leftover)
      .map(({ personId }) => personId),
  );
  for (const personId of lucky) extras.set(personId, extrasOf(personId) + direction);
  return shares.map(({ personId, cents }) => {
    const extraCent = lucky.has(personId);
    return { personId, cents: cents + Number(extraCent), extraCent };
  });
}
