import type { ItemInput } from './bills.schemas.js';

type ExampleItem = Omit<ItemInput, 'shares'> & { shares: [seat: number, units: number][] };

const each = (...seats: number[]): [number, number][] => seats.map((seat) => [seat, 1]);

export const exampleBill = {
  name: 'Aniversário do Tavinho',
  people: [
    { name: 'Bia' },
    { name: 'Tavinho', pixKey: 'tavinho@example.com' },
    { name: 'Nando', paysService: false },
    { name: 'Lu', pixKey: 'lu@example.com' },
    { name: 'Seu Osmar' },
  ],
  coverCents: 900,
  items: [
    { kind: 'garrafa', name: 'Cerveja 600 ml', unitCents: 1490, quantity: 6, split: 'units', shares: [[0, 1], [1, 2], [3, 2], [4, 1]] },
    { kind: 'espetinho', name: 'Espetinho de carne', unitCents: 1100, quantity: 5, split: 'units', shares: [[0, 1], [1, 1], [2, 2], [4, 1]] },
    { kind: 'refrigerante', name: 'Guaraná', unitCents: 750, quantity: 2, split: 'units', shares: [[2, 2]] },
    { kind: 'caipirinha', name: 'Caipirinha de limão', unitCents: 2200, quantity: 1, split: 'equal', shares: each(0, 3) },
    { kind: 'copo', name: 'Chope', unitCents: 990, quantity: 3, split: 'units', shares: [[1, 1], [4, 2]] },
    { kind: 'papelzinho', name: 'Bolo da padaria', unitCents: 6850, quantity: 1, split: 'equal', shares: each(0, 2, 3, 4) },
    { kind: 'fritas', name: 'Porção de fritas', unitCents: 4290, quantity: 1, split: 'equal', shares: [] },
  ] satisfies ExampleItem[],
  payments: [
    { seat: 1, amountCents: 15000 },
    { seat: 3, amountCents: 10000 },
  ],
};
