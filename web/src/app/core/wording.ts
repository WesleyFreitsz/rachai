import type { Bill, Item, Person } from './models';
import { formatCents } from './money';

const list = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

export type Step = { text: string } & (
  | { action: 'add' | 'close' | 'wait' }
  | { action: 'divide'; itemId: string }
  | { action: 'pay'; missingCents: number }
  | { action: 'transfer'; transferId: string }
);

export function whoShares(item: Item, people: Person[]): string {
  if (item.shares.length === 0) return 'sem dono';
  const names = people.flatMap(({ id, name }) => {
    const share = item.shares.find(({ personId }) => personId === id);
    if (!share) return [];
    return item.split === 'units' ? `${name} ${share.units}` : name;
  });
  if (item.split === 'equal' && names.length === people.length && people.length > 2) return 'todo mundo';
  return names.length > 4 ? `${names.slice(0, 3).join(', ')} e mais ${names.length - 3}` : list.format(names);
}

export function missingUnits(item: Item): number {
  return item.split === 'units' ? item.unassignedCents / item.unitCents : 0;
}

export function explainEqualSplit(totalCents: number, people: number): string {
  if (people === 0) return 'Ninguém marcado ainda. Dá para lançar assim e dividir depois, na mesa.';
  if (people === 1) return `Fica tudo para uma pessoa: ${formatCents(totalCents)}.`;
  const base = Math.floor(totalCents / people);
  const extra = totalCents % people;
  if (extra === 0) return `${people} pessoas, ${formatCents(base)} cada.`;
  const more = extra === 1 ? 'uma paga' : `${extra} pagam`;
  const less = people - extra === 1 ? 'uma paga' : `${people - extra} pagam`;
  return `Não divide certo por ${people}: ${more} ${formatCents(base + 1)} e ${less} ${formatCents(base)}. O centavo a mais vai para quem pegou menos sobras até aqui.`;
}

export function balanceOf({ balanceCents }: Person): string {
  if (balanceCents === 0) return 'acertado';
  return balanceCents < 0 ? `paga ${formatCents(-balanceCents)}` : `recebe ${formatCents(balanceCents)}`;
}

function closedStep({ transfers, people }: Bill, me: Person | null): Step {
  const pending = transfers.filter(({ paid }) => !paid);
  if (pending.length === 0) {
    return {
      action: 'wait',
      text: transfers.length
        ? 'Todo mundo acertou. Pode levantar da mesa.'
        : 'Cada um já pagou a sua parte. Ninguém deve nada.',
    };
  }
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name;
  const mine = pending.find(({ fromId }) => fromId === me?.id) ?? pending.find(({ toId }) => toId === me?.id);
  if (mine) {
    const amount = formatCents(mine.amountCents);
    return {
      action: 'transfer',
      transferId: mine.id,
      text:
        mine.fromId === me?.id
          ? `Você paga ${amount} a ${nameOf(mine.toId)}.`
          : `${nameOf(mine.fromId)} paga ${amount} a você.`,
    };
  }
  const count = pending.length === 1 ? 'Falta 1 Pix' : `Faltam ${pending.length} Pix`;
  return { action: 'wait', text: `${count} para acertar a mesa.${me ? ' Nenhum é seu.' : ''}` };
}

export function nextStep(bill: Bill, me: Person | null): Step {
  if (bill.closed) return closedStep(bill, me);
  const { totals, items } = bill;
  if (items.length === 0) return { action: 'add', text: 'A comanda está em branco. Lance o primeiro item.' };
  const loose = items.find(({ unassignedCents }) => unassignedCents > 0);
  if (loose) {
    const units = missingUnits(loose);
    const missing = units > 0 && units < loose.quantity ? ` (${units} de ${loose.quantity})` : '';
    return {
      action: 'divide',
      itemId: loose.id,
      text: `${loose.name}${missing} está sem dono. Arraste até quem consumiu ou marque os nomes.`,
    };
  }
  const missingCents = totals.totalCents - totals.paidCents;
  if (missingCents > 0) {
    return {
      action: 'pay',
      missingCents,
      text: `Falta dizer quem pagou ${formatCents(missingCents)} ao bar.`,
    };
  }
  if (missingCents < 0) {
    return {
      action: 'wait',
      text: `Os pagamentos passaram da conta em ${formatCents(-missingCents)}. Confira os valores.`,
    };
  }
  return { action: 'close', text: 'Tudo dividido e o bar está pago.' };
}
