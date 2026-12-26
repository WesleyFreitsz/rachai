import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Balance, EXACT_LIMIT, settle, type Transfer } from './settle.js';

function randomizer(seed: number): (limit: number) => number {
  let state = seed;
  return (limit) => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
}

function randomBalances(next: (limit: number) => number, people: number, spread: number): Balance[] {
  const cents = Array.from({ length: people - 1 }, () => next(spread * 2 + 1) - spread);
  return [...cents, -cents.reduce((sum, value) => sum + value, 0)].map((value, index) => ({
    personId: `p${index}`,
    cents: value,
  }));
}

function fewestByBruteForce(balances: Balance[]): number {
  const debts = balances.map(({ cents }) => cents);
  const search = (start: number): number => {
    while (start < debts.length && debts[start] === 0) start++;
    if (start === debts.length) return 0;
    let fewest = Infinity;
    for (let other = start + 1; other < debts.length; other++) {
      if (debts[start]! * debts[other]! >= 0) continue;
      debts[other]! += debts[start]!;
      fewest = Math.min(fewest, 1 + search(start + 1));
      debts[other]! -= debts[start]!;
    }
    return fewest;
  };
  return search(0);
}

function assertSettles(balances: Balance[], transfers: Transfer[]): void {
  const left = new Map(balances.map(({ personId, cents }) => [personId, cents]));
  const original = new Map(left);
  for (const { fromId, toId, cents } of transfers) {
    assert.ok(Number.isInteger(cents) && cents > 0);
    assert.ok(original.get(fromId)! < 0, 'quem tem a receber não paga');
    assert.ok(original.get(toId)! > 0, 'quem deve não recebe');
    left.set(fromId, left.get(fromId)! + cents);
    left.set(toId, left.get(toId)! - cents);
  }
  assert.deepEqual([...new Set(left.values())], [0], 'todo saldo termina em zero');
}

test('zera todo mundo com o mesmo número de transferências da força bruta', () => {
  const next = randomizer(20261226);
  for (let round = 0; round < 1500; round++) {
    const balances = randomBalances(next, 2 + next(6), 1 + next(12));
    const transfers = settle(balances);
    assertSettles(balances, transfers.length ? transfers : []);
    assert.equal(transfers.length, fewestByBruteForce(balances), JSON.stringify(balances));
  }
});

test('acha os grupos que se pagam entre si, onde o guloso faria transferência a mais', () => {
  const cents = [-600, -400, -300, 500, 500, 300];
  const balances = cents.map((value, index) => ({ personId: `p${index}`, cents: value }));
  assert.equal(settle(balances).length, 4);
  const pairs = [-700, -500, -200, 600, 700, 100].map((value, index) => ({
    personId: `p${index}`,
    cents: value,
  }));
  assert.equal(settle(pairs).length, 4);
});

test('no limite do algoritmo exato e acima dele a conta também fecha', () => {
  const next = randomizer(7);
  for (const people of [EXACT_LIMIT, EXACT_LIMIT + 1, 20]) {
    const balances = randomBalances(next, people, 90_000);
    const transfers = settle(balances);
    assertSettles(balances, transfers);
    assert.ok(transfers.length < people);
  }
});

test('sem saldo não há transferência, e saldo que não fecha é erro', () => {
  assert.deepEqual(settle([{ personId: 'a', cents: 0 }]), []);
  assert.throws(() => settle([{ personId: 'a', cents: 1 }]));
});
