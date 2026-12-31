import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { BillStore } from '../core/bill-store';
import {
  type Bill,
  type Item,
  type ItemInput,
  itemKinds,
  type ItemKind,
  type SplitMode,
} from '../core/models';
import { CentsPipe, centsToField, parseCents } from '../core/money';
import { explainEqualSplit, whoShares } from '../core/wording';
import { Sheet } from '../shared/sheet';
import { coasterUrl } from '../table/coaster-art';

const kinds = Object.entries(itemKinds).map(([id, label]) => ({ id: id as ItemKind, label }));

@Component({
  selector: 'app-item-sheet',
  imports: [CentsPipe, Sheet],
  templateUrl: './item-sheet.html',
  styleUrl: './item-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemSheet implements OnInit {
  readonly bill = input.required<Bill>();
  readonly item = input<Item | null>(null);
  readonly gone = input(false);
  readonly closed = output();

  protected readonly store = inject(BillStore);
  protected readonly kinds = kinds;
  protected readonly kind = signal<ItemKind>('garrafa');
  protected readonly name = signal('');
  protected readonly price = signal('');
  protected readonly quantity = signal(1);
  protected readonly split = signal<SplitMode>('equal');
  protected readonly units = signal<Record<string, number>>({});
  protected readonly complaint = signal<string | null>(null);
  private readonly version = signal(0);
  private readonly sheet = viewChild.required(Sheet);

  protected readonly people = computed(() =>
    this.bill().people.map((person) => ({
      ...person,
      art: coasterUrl(person.seat),
      units: this.units()[person.id] ?? 0,
    })),
  );
  protected readonly unitCents = computed(() => parseCents(this.price()));
  protected readonly mode = computed<SplitMode>(() => (this.quantity() > 1 ? this.split() : 'equal'));
  protected readonly left = computed(
    () => this.quantity() - this.people().reduce((sum, { units }) => sum + units, 0),
  );
  protected readonly chosen = computed(() => this.people().filter(({ units }) => units > 0).length);
  protected readonly explanation = computed(() => {
    const cents = this.unitCents();
    if (!cents) return '';
    if (this.mode() === 'equal') return explainEqualSplit(cents * this.quantity(), this.chosen());
    if (this.left() === 0) return 'Todas as unidades têm dono.';
    const [count, noun] = [Math.abs(this.left()), Math.abs(this.left()) === 1 ? 'unidade' : 'unidades'];
    return this.left() > 0
      ? `Falta dizer de quem é ${count} ${noun}.`
      : `Tem ${count} ${noun} a mais que o pedido.`;
  });
  protected readonly rival = computed(() => {
    const item = this.item();
    if (!item || this.gone() || this.store.busy() || item.version === this.version()) return null;
    return { ...item, who: whoShares(item, this.bill().people) };
  });

  ngOnInit(): void {
    const item = this.item();
    if (item) this.fill(item);
    else this.markEveryone();
  }

  protected fill(item: Item): void {
    this.version.set(item.version);
    this.kind.set(item.kind);
    this.name.set(item.name);
    this.price.set(centsToField(item.unitCents));
    this.quantity.set(item.quantity);
    this.split.set(item.split);
    this.units.set(Object.fromEntries(item.shares.map(({ personId, units }) => [personId, units])));
  }

  protected keepMine(item: Item): void {
    this.version.set(item.version);
  }

  protected markEveryone(): void {
    this.units.set(Object.fromEntries(this.bill().people.map(({ id }) => [id, 1])));
  }

  protected chooseSplit(split: SplitMode): void {
    this.split.set(split);
    if (split === 'equal') {
      this.units.update((units) =>
        Object.fromEntries(Object.entries(units).map(([id, count]) => [id, Math.min(count, 1)])),
      );
    } else if (this.left() < 0) {
      this.units.set({});
    }
  }

  protected setUnits(id: string, units: number): void {
    this.units.update((current) => ({ ...current, [id]: Math.max(0, units) }));
  }

  protected changeQuantity(amount: number): void {
    this.quantity.update((quantity) => Math.min(99, Math.max(1, quantity + amount)));
    if (this.mode() === 'equal') this.chooseSplit('equal');
  }

  protected save(event: Event): void {
    event.preventDefault();
    const unitCents = this.unitCents();
    if (!unitCents) {
      this.complaint.set('Escreva o preço como 14,90.');
      return;
    }
    if (this.mode() === 'units' && this.left() < 0) {
      this.complaint.set('Foram marcadas mais unidades do que as pedidas.');
      return;
    }
    this.complaint.set(null);
    const input: ItemInput = {
      kind: this.kind(),
      name: this.name().trim() || itemKinds[this.kind()],
      unitCents,
      quantity: this.quantity(),
      split: this.mode(),
      shares: this.people().flatMap(({ id, units }) => (units > 0 ? { personId: id, units } : [])),
    };
    const done = () => this.sheet().dismiss();
    const item = this.item();
    if (item) this.store.editItem(item.id, this.version(), input, done);
    else this.store.addItem(input, done);
  }

  protected remove(item: Item): void {
    this.store.removeItem(item.id, this.version(), () => this.sheet().dismiss());
  }
}
