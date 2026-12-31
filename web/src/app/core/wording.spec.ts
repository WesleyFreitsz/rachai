import { bill, item, person } from '../testing/bills';
import { explainEqualSplit, nextStep } from './wording';

const plain = (text: string) => text.replaceAll('\u00a0', ' ');

describe('explainEqualSplit', () => {
  it('diz para quem vai a sobra, e as partes somam o total', () => {
    expect(plain(explainEqualSplit(1000, 3))).toContain('uma paga R$ 3,34 e 2 pagam R$ 3,33');
    expect(plain(explainEqualSplit(1001, 3))).toContain('2 pagam R$ 3,34 e uma paga R$ 3,33');
    expect(plain(explainEqualSplit(3000, 3))).toBe('3 pessoas, R$ 10,00 cada.');
  });
});

describe('nextStep', () => {
  const totals = { ...bill().totals, totalCents: 3300, paidCents: 0 };

  it('leva da comanda em branco até o fechamento', () => {
    expect(nextStep(bill(), null).action).toBe('add');
    const loose = item({ unassignedCents: 3000, shares: [] });
    expect(nextStep(bill({ items: [loose], totals }), null)).toMatchObject({
      action: 'divide',
      itemId: 'fritas',
    });
    expect(nextStep(bill({ items: [item()], totals }), null)).toMatchObject({
      action: 'pay',
      missingCents: 3300,
    });
    const overpaid = { ...totals, paidCents: 3400 };
    expect(nextStep(bill({ items: [item()], totals: overpaid }), null).action).toBe('wait');
    const settled = { ...totals, paidCents: 3300 };
    expect(nextStep(bill({ items: [item()], totals: settled }), null).action).toBe('close');
  });

  it('com a conta fechada, mostra primeiro o Pix que a pessoa tem que fazer', () => {
    const people = ['Ana', 'Beto', 'Caio'].map((name) => person(name));
    const transfers = [
      { id: 't1', fromId: 'Caio', toId: 'Beto', amountCents: 500, paid: false },
      { id: 't2', fromId: 'Beto', toId: 'Ana', amountCents: 1650, paid: false },
    ];
    const closed = bill({ closed: true, people, transfers });
    const step = nextStep(closed, people[1]);
    expect(step).toMatchObject({ action: 'transfer', transferId: 't2' });
    expect(plain(step.text)).toBe('Você paga R$ 16,50 a Ana.');
    expect(nextStep(closed, null)).toMatchObject({
      action: 'wait',
      text: 'Faltam 2 Pix para acertar a mesa.',
    });
    const paid = transfers.map((transfer) => ({ ...transfer, paid: true }));
    expect(nextStep({ ...closed, transfers: paid }, people[1]).text).toContain('Todo mundo acertou');
  });
});
