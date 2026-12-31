import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { BillStore } from '../core/bill-store';
import type { Bill } from '../core/models';
import { CentsPipe } from '../core/money';
import { balanceOf } from '../core/wording';
import { Sheet } from '../shared/sheet';
import { coasterUrl } from '../table/coaster-art';
import { PixKeyForm } from './pix-key-form';

@Component({
  selector: 'app-person-sheet',
  imports: [CentsPipe, PixKeyForm, Sheet],
  templateUrl: './person-sheet.html',
  styleUrl: './person-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonSheet {
  readonly bill = input.required<Bill>();
  readonly personId = input.required<string>();
  readonly closed = output();

  protected readonly store = inject(BillStore);
  protected readonly changingKey = signal(false);
  private readonly sheet = viewChild.required(Sheet);

  protected readonly person = computed(() => {
    const person = this.bill().people.find(({ id }) => id === this.personId());
    return person ? { ...person, art: coasterUrl(person.seat), balance: balanceOf(person) } : null;
  });
  protected readonly name = linkedSignal(() => this.person()?.name ?? '');
  protected readonly mine = computed(() => this.store.me()?.id === this.personId());
  protected readonly canFree = computed(() => !this.mine() && this.store.me()?.seat === 0);
  protected readonly consumed = computed(() =>
    this.bill().items.flatMap(({ id, name, split, shares }) => {
      const share = shares.find(({ personId }) => personId === this.personId());
      if (!share) return [];
      const how = split === 'units' ? `${share.units} ×` : shares.length > 1 ? `1/${shares.length} de` : '';
      return [{ id, text: `${how} ${name}`.trim(), cents: share.cents }];
    }),
  );
  protected readonly removable = computed(
    () =>
      this.consumed().length === 0 &&
      !this.bill().payments.some(({ personId }) => personId === this.personId()),
  );

  protected rename(event: Event): void {
    event.preventDefault();
    const name = this.name().trim();
    if (name && name !== this.person()?.name) this.store.updatePerson(this.personId(), { name });
  }

  protected remove(): void {
    this.store.removePerson(this.personId(), () => this.sheet().dismiss());
  }
}
