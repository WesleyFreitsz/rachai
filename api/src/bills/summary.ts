import { type ExtraCents, splitCents } from './split.js';

export const splitModes = ['equal', 'units'] as const;
export type SplitMode = (typeof splitModes)[number];

export interface BillFacts {
  servicePercent: number;
  coverCents: number;
  discountCents: number;
  people: { id: string; paysService: boolean }[];
  items: {
    id: string;
    unitCents: number;
    quantity: number;
    split: SplitMode;
    shares: { personId: string; units: number }[];
  }[];
  payments: { personId: string; amountCents: number }[];
}

export interface ItemShare {
  personId: string;
  units: number;
  cents: number;
  extraCent: boolean;
}

export interface ItemSummary {
  id: string;
  totalCents: number;
  unassignedCents: number;
  shares: ItemShare[];
}

export interface PersonSummary {
  id: string;
  consumptionCents: number;
  serviceCents: number;
  coverCents: number;
  discountCents: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  extraCents: number;
}

export interface Totals {
  consumptionCents: number;
  serviceCents: number;
  coverCents: number;
  discountCents: number;
  totalCents: number;
  paidCents: number;
  unassignedCents: number;
}

export interface Summary {
  items: ItemSummary[];
  people: PersonSummary[];
  totals: Totals;
}

const sumOf = <T>(rows: T[], centsOf: (row: T) => number) => rows.reduce((sum, row) => sum + centsOf(row), 0);

function summarizeItem(item: BillFacts['items'][number], extras: ExtraCents): ItemSummary {
  const totalCents = item.unitCents * item.quantity;
  const shares =
    item.split === 'units'
      ? item.shares.map(({ personId, units }) => ({
          personId,
          units,
          cents: units * item.unitCents,
          extraCent: false,
        }))
      : splitCents(
          totalCents,
          item.shares.map(({ personId }) => ({ personId, weight: 1 })),
          extras,
        ).map((portion) => ({ ...portion, units: 1 }));
  return { id: item.id, totalCents, shares, unassignedCents: totalCents - sumOf(shares, ({ cents }) => cents) };
}

export function summarize(facts: BillFacts): Summary {
  const extras: ExtraCents = new Map();
  const items = facts.items.map((item) => summarizeItem(item, extras));

  const consumed = new Map<string, number>();
  for (const { personId, cents } of items.flatMap(({ shares }) => shares)) {
    consumed.set(personId, (consumed.get(personId) ?? 0) + cents);
  }
  const weights = facts.people.map(({ id }) => ({ personId: id, weight: consumed.get(id) ?? 0 }));
  const serviceWeights = weights.filter((_, index) => facts.people[index]?.paysService);

  const serviceBase = sumOf(serviceWeights, ({ weight }) => weight);
  const serviceCents = Math.round((serviceBase * facts.servicePercent) / 100);
  const discountCents = Math.min(
    facts.discountCents,
    sumOf(weights, ({ weight }) => weight),
  );
  const centsById = (portions: { personId: string; cents: number }[]) =>
    new Map(portions.map(({ personId, cents }) => [personId, cents]));
  const service = centsById(splitCents(serviceCents, serviceWeights, extras));
  const discount = centsById(splitCents(discountCents, weights, extras, true));

  const people = facts.people.map(({ id }): PersonSummary => {
    const amounts = {
      consumptionCents: consumed.get(id) ?? 0,
      serviceCents: service.get(id) ?? 0,
      coverCents: facts.coverCents,
      discountCents: discount.get(id) ?? 0,
    };
    const totalCents =
      amounts.consumptionCents + amounts.serviceCents + amounts.coverCents - amounts.discountCents;
    const paidCents = sumOf(
      facts.payments.filter(({ personId }) => personId === id),
      ({ amountCents }) => amountCents,
    );
    return {
      id,
      ...amounts,
      totalCents,
      paidCents,
      balanceCents: paidCents - totalCents,
      extraCents: Math.max(0, extras.get(id) ?? 0),
    };
  });

  const unassignedCents = sumOf(items, (item) => item.unassignedCents);
  return {
    items,
    people,
    totals: {
      consumptionCents: sumOf(items, (item) => item.totalCents),
      serviceCents,
      coverCents: facts.coverCents * people.length,
      discountCents,
      totalCents: sumOf(people, (person) => person.totalCents) + unassignedCents,
      paidCents: sumOf(people, (person) => person.paidCents),
      unassignedCents,
    },
  };
}
