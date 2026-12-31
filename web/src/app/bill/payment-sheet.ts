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
import { centsToField, parseCents } from '../core/money';
import { Sheet } from '../shared/sheet';
import { coasterUrl } from '../table/coaster-art';

@Component({
  selector: 'app-payment-sheet',
  imports: [Sheet],
  template: `
    <app-sheet
      heading="Quem pagou ao bar?"
      [failure]="complaint() ?? store.failure()"
      (closed)="closed.emit()"
    >
      <form (submit)="save($event)">
        <fieldset>
          <legend class="hidden">Quem pagou</legend>
          @for (person of people(); track person.id) {
            <label>
              <input
                type="radio"
                name="payer"
                required
                [checked]="person.id === payerId()"
                (change)="payerId.set(person.id)"
              />
              <img [src]="person.art" width="40" height="40" alt="" />
              <span>{{ person.name }}</span>
            </label>
          }
        </fieldset>
        <label class="field">
          <span>Quanto passou no cartão ou deu em dinheiro</span>
          <input
            #amountField
            required
            inputmode="decimal"
            autocomplete="off"
            [value]="amount()"
            (input)="amount.set(amountField.value)"
          />
        </label>
        <button class="button" [disabled]="store.busy()">Registrar pagamento</button>
      </form>
    </app-sheet>
  `,
  styles: `
    form {
      display: grid;
      gap: 20px;
      justify-items: start;
    }
    fieldset,
    .field {
      width: 100%;
    }
    fieldset label {
      display: grid;
      grid-template-columns: auto 40px minmax(0, 1fr);
      gap: 12px;
      align-items: center;
      min-height: 56px;
      border-bottom: 1px solid var(--rule);
    }
    img {
      border-radius: 50%;
      box-shadow: 1px 2px 3px rgb(58 34 14 / 45%);
    }
    fieldset span {
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentSheet {
  readonly bill = input.required<Bill>();
  readonly cents = input.required<number>();
  readonly closed = output();

  protected readonly store = inject(BillStore);
  protected readonly payerId = linkedSignal(() => this.store.me()?.id ?? null);
  protected readonly amount = linkedSignal(() => centsToField(this.cents()));
  protected readonly complaint = signal<string | null>(null);
  protected readonly people = computed(() =>
    this.bill().people.map(({ id, name, seat }) => ({ id, name, art: coasterUrl(seat) })),
  );
  private readonly sheet = viewChild.required(Sheet);

  protected save(event: Event): void {
    event.preventDefault();
    const [payerId, cents] = [this.payerId(), parseCents(this.amount())];
    if (!payerId || !cents) {
      this.complaint.set(payerId ? 'Escreva o valor como 14,90.' : 'Marque quem pagou.');
      return;
    }
    this.complaint.set(null);
    this.store.addPayment(payerId, cents, () => this.sheet().dismiss());
  }
}
