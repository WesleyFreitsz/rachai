import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { BillStore } from '../core/bill-store';
import type { Item } from '../core/models';
import { formatCents } from '../core/money';
import { balanceOf, nextStep, type Step } from '../core/wording';
import { type TableNote, type TablePerson, type TableThing, TableTop } from '../table/table-top';
import { Comanda } from './comanda';
import { FeesSheet } from './fees-sheet';
import { ItemSheet } from './item-sheet';
import { PaymentSheet } from './payment-sheet';
import { PersonSheet } from './person-sheet';
import { SeatSheet } from './seat-sheet';
import { ShareSheet } from './share-sheet';
import { TransferSheet } from './transfer-sheet';

type OpenSheet =
  | { kind: 'item'; id: string | null }
  | { kind: 'person' | 'transfer'; id: string }
  | { kind: 'payment'; cents: number }
  | { kind: 'fees' | 'share' };

const THINGS_ON_TABLE = 14;

const stepButtons: Record<Exclude<Step['action'], 'wait'>, string> = {
  add: 'Lançar item',
  divide: 'Marcar quem consumiu',
  pay: 'Registrar pagamento',
  close: 'Fechar a conta',
  transfer: 'Abrir o bilhete',
};

@Component({
  selector: 'app-bill-page',
  imports: [
    Comanda,
    FeesSheet,
    ItemSheet,
    PaymentSheet,
    PersonSheet,
    RouterLink,
    SeatSheet,
    ShareSheet,
    TableTop,
    TransferSheet,
  ],
  providers: [BillStore],
  templateUrl: './bill-page.html',
  styleUrl: './bill-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillPage {
  readonly secret = input.required<string>();

  protected readonly store = inject(BillStore);
  protected readonly bill = this.store.bill;
  protected readonly sheet = signal<OpenSheet | null>(null);
  protected readonly justLooking = signal(false);

  protected readonly step = computed(() => {
    const bill = this.bill();
    if (!bill) return null;
    const step = nextStep(bill, this.store.me());
    return { ...step, button: step.action === 'wait' ? null : stepButtons[step.action] };
  });
  protected readonly asking = computed(
    () => !!this.bill() && !this.store.me() && !this.justLooking() && !this.sheet(),
  );

  protected readonly people = computed<TablePerson[]>(() => {
    const bill = this.bill();
    return (bill?.people ?? []).map((person) => ({
      id: person.id,
      design: person.seat,
      name: person.name,
      detail: bill?.closed ? balanceOf(person) : formatCents(person.totalCents),
    }));
  });
  protected readonly things = computed<TableThing[]>(() => {
    const bill = this.bill();
    if (!bill || bill.closed) return [];
    const newest = bill.items.toReversed();
    const chosen = new Set(
      [
        ...newest.filter(({ unassignedCents }) => unassignedCents > 0),
        ...newest.filter(({ unassignedCents }) => unassignedCents === 0),
      ].slice(0, THINGS_ON_TABLE),
    );
    return bill.items
      .filter((item) => chosen.has(item))
      .map(({ id, kind, name, unassignedCents, shares }) => ({
        id,
        kind,
        name,
        loose: unassignedCents > 0,
        people: shares.map(({ personId }) => personId),
      }));
  });
  protected readonly notes = computed<TableNote[]>(() => {
    const bill = this.bill();
    const nameOf = (id: string) => bill?.people.find((person) => person.id === id)?.name;
    return (bill?.transfers ?? []).map(({ id, fromId, toId, amountCents, paid }) => ({
      id,
      fromId,
      toId,
      paid,
      label: formatCents(amountCents),
      detail: `${nameOf(fromId)} paga a ${nameOf(toId)}`,
    }));
  });

  private readonly itemId = computed(() => {
    const sheet = this.sheet();
    return sheet?.kind === 'item' ? sheet.id : null;
  });
  private readonly found = computed(() => this.bill()?.items.find(({ id }) => id === this.itemId()) ?? null);
  protected readonly item = linkedSignal<{ id: string | null; found: Item | null }, Item | null>({
    source: () => ({ id: this.itemId(), found: this.found() }),
    computation: ({ id, found }, previous) =>
      found ?? (id && previous?.source.id === id ? previous.value : null),
  });
  protected readonly itemGone = computed(() => !!this.item() && !this.found() && !this.store.busy());

  constructor() {
    effect(() => this.store.secret.set(this.secret()));
  }

  protected show(sheet: OpenSheet): void {
    this.store.clearFailure();
    this.sheet.set(sheet);
  }

  protected askWhoIAm(): void {
    this.sheet.set(null);
    this.justLooking.set(false);
  }

  protected follow(step: Step): void {
    switch (step.action) {
      case 'add':
        this.show({ kind: 'item', id: null });
        break;
      case 'divide':
        this.show({ kind: 'item', id: step.itemId });
        break;
      case 'pay':
        this.show({ kind: 'payment', cents: step.missingCents });
        break;
      case 'transfer':
        this.show({ kind: 'transfer', id: step.transferId });
        break;
      case 'close':
        this.store.close();
        scrollTo({ top: 0 });
        break;
    }
  }

  protected divide({ thing, person }: { thing: TableThing; person: TablePerson }): void {
    const item = this.bill()?.items.find(({ id }) => id === thing.id);
    if (!item) return;
    const shares = item.shares.some(({ personId }) => personId === person.id);
    if (item.split === 'equal' && shares) {
      this.store.notice.set({ text: `${person.name} já divide ${item.name}.` });
      return;
    }
    const notice =
      item.split === 'units'
        ? `Mais uma unidade de ${item.name} para ${person.name}.`
        : `${person.name} entrou na divisão de ${item.name}.`;
    this.store.assignItem(item.id, person.id, notice);
  }
}
