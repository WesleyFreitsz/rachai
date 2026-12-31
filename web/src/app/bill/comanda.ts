import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { BillStore } from '../core/bill-store';
import type { Bill } from '../core/models';
import { CentsPipe } from '../core/money';
import { balanceOf, whoShares } from '../core/wording';
import { coasterUrl } from '../table/coaster-art';

@Component({
  selector: 'app-comanda',
  imports: [CentsPipe, DatePipe],
  templateUrl: './comanda.html',
  styleUrl: './comanda.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Comanda {
  readonly bill = input.required<Bill>();
  readonly itemPicked = output<string | null>();
  readonly personPicked = output<string>();
  readonly transferPicked = output<string>();
  readonly feesPicked = output();
  readonly sharePicked = output();
  readonly paymentPicked = output<number>();

  protected readonly store = inject(BillStore);
  protected readonly newcomer = signal('');

  private readonly names = computed(() => new Map(this.bill().people.map(({ id, name }) => [id, name])));
  protected readonly items = computed(() =>
    this.bill().items.map((item) => ({ ...item, who: whoShares(item, this.bill().people) })),
  );
  protected readonly people = computed(() =>
    this.bill().people.map((person) => ({
      ...person,
      art: coasterUrl(person.seat),
      me: person.id === this.store.me()?.id,
      balance: balanceOf(person),
    })),
  );
  protected readonly payments = computed(() =>
    this.bill().payments.map((payment) => ({ ...payment, name: this.names().get(payment.personId) })),
  );
  protected readonly transfers = computed(() =>
    this.bill().transfers.map((transfer) => ({
      ...transfer,
      from: this.names().get(transfer.fromId),
      to: this.names().get(transfer.toId),
    })),
  );
  protected readonly missingCents = computed(() => {
    const { totalCents, paidCents } = this.bill().totals;
    return Math.max(0, totalCents - paidCents);
  });
  protected readonly anyPaid = computed(() => this.bill().transfers.some(({ paid }) => paid));

  protected seat(event: Event): void {
    event.preventDefault();
    const name = this.newcomer().trim();
    if (name) this.store.addPerson(name, () => this.newcomer.set(''));
  }
}
