import type { Bill, Item, Person } from '../core/models';

export const person = (id: string, changes: Partial<Person> = {}): Person => ({
  id,
  name: id,
  seat: 0,
  paysService: true,
  seated: false,
  hasPixKey: false,
  consumptionCents: 0,
  serviceCents: 0,
  coverCents: 0,
  discountCents: 0,
  totalCents: 0,
  paidCents: 0,
  balanceCents: 0,
  extraCents: 0,
  ...changes,
});

export const item = (changes: Partial<Item> = {}): Item => ({
  id: 'fritas',
  version: 1,
  kind: 'fritas',
  name: 'Fritas',
  unitCents: 3000,
  quantity: 1,
  split: 'equal',
  totalCents: 3000,
  unassignedCents: 0,
  shares: [{ personId: 'Ana', units: 1, cents: 3000, extraCent: false }],
  ...changes,
});

export const bill = (changes: Partial<Bill> = {}): Bill => ({
  name: 'Sexta',
  example: false,
  revision: 1,
  closed: false,
  expiresAt: '2027-01-30T12:00:00.000Z',
  servicePercent: 10,
  coverCents: 0,
  discountCents: 0,
  people: [person('Ana', { seated: true }), person('Beto', { seat: 1 })],
  items: [],
  payments: [],
  transfers: [],
  totals: {
    consumptionCents: 0,
    serviceCents: 0,
    coverCents: 0,
    discountCents: 0,
    totalCents: 0,
    paidCents: 0,
    unassignedCents: 0,
  },
  ...changes,
});
