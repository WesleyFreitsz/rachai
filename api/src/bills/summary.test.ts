import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type BillFacts, summarize } from './summary.js';

const facts = (changes: Partial<BillFacts>): BillFacts => ({
  servicePercent: 0,
  coverCents: 0,
  discountCents: 0,
  people: ['ana', 'beto', 'caio'].map((id) => ({ id, paysService: true })),
  items: [],
  payments: [],
  ...changes,
});

const equal = (id: string, unitCents: number, ...people: string[]): BillFacts['items'][number] => ({
  id,
  unitCents,
  quantity: 1,
  split: 'equal',
  shares: people.map((personId) => ({ personId, units: 1 })),
});

const totals = (input: BillFacts) => summarize(input).people.map(({ totalCents }) => totalCents);

test('a soma das partes é a conta, para qualquer mistura de itens, taxas e desconto', () => {
  let state = 99;
  const next = (limit: number) => (state = (state * 48271) % 2147483647) % limit;
  for (let round = 0; round < 800; round++) {
    const people = Array.from({ length: 1 + next(9) }, (_, index) => ({
      id: `p${index}`,
      paysService: next(4) > 0,
    }));
    const items = Array.from({ length: next(8) }, (_, index) => {
      const quantity = 1 + next(6);
      const some = people.filter(() => next(2) > 0);
      return {
        id: `i${index}`,
        unitCents: 1 + next(9000),
        quantity,
        split: 'equal' as const,
        shares: some.map(({ id }) => ({ personId: id, units: 1 })),
      };
    });
    const input = facts({
      people,
      items,
      servicePercent: next(16),
      coverCents: next(1500),
      discountCents: next(4000),
    });
    const { totals: sums, people: parts, items: lines } = summarize(input);
    assert.equal(
      parts.reduce((sum, { totalCents }) => sum + totalCents, 0) + sums.unassignedCents,
      sums.consumptionCents + sums.serviceCents + sums.coverCents - sums.discountCents,
    );
    assert.ok(parts.every(({ totalCents }) => Number.isInteger(totalCents) && totalCents >= 0));
    for (const { totalCents, unassignedCents, shares } of lines) {
      assert.equal(
        shares.reduce((sum, { cents }) => sum + cents, 0),
        totalCents - unassignedCents,
      );
    }
  }
});

test('o centavo que sobra vai para quem pagou menos sobras até ali', () => {
  const input = facts({
    items: [equal('fritas', 1000, 'ana', 'beto', 'caio'), equal('espeto', 1000, 'ana', 'beto', 'caio')],
  });
  const { items, people } = summarize(input);
  assert.deepEqual(
    items.map(({ shares }) => shares.map(({ cents }) => cents)),
    [
      [334, 333, 333],
      [333, 334, 333],
    ],
  );
  assert.deepEqual(
    people.map(({ extraCents }) => extraCents),
    [1, 1, 0],
  );
});

test('por quantidade, cada um paga as unidades que tomou e o resto fica sem dono', () => {
  const beers = {
    id: 'cerveja',
    unitCents: 1490,
    quantity: 4,
    split: 'units' as const,
    shares: [{ personId: 'ana', units: 3 }],
  };
  const { items, totals: sums } = summarize(facts({ items: [beers] }));
  assert.equal(items[0]?.shares[0]?.cents, 4470);
  assert.equal(sums.unassignedCents, 1490);
  assert.equal(sums.totalCents, 5960);
});

test('serviço incide só no consumo de quem aceitou pagar', () => {
  const input = facts({
    servicePercent: 10,
    people: [
      { id: 'ana', paysService: true },
      { id: 'beto', paysService: false },
    ],
    items: [equal('jantar', 5000, 'ana', 'beto')],
  });
  assert.deepEqual(totals(input), [2750, 2500]);
});

test('couvert é por pessoa e desconto maior que o consumo não deixa ninguém negativo', () => {
  const input = facts({ coverCents: 800, discountCents: 99_999, items: [equal('chope', 1001, 'ana', 'beto')] });
  assert.deepEqual(totals(input), [800, 800, 800]);
});

test('o saldo é o que a pessoa pagou ao bar menos a parte dela', () => {
  const input = facts({
    items: [equal('mesa', 9000, 'ana', 'beto', 'caio')],
    payments: [
      { personId: 'ana', amountCents: 5000 },
      { personId: 'ana', amountCents: 4000 },
    ],
  });
  assert.deepEqual(
    summarize(input).people.map(({ balanceCents }) => balanceCents),
    [6000, -3000, -3000],
  );
});
