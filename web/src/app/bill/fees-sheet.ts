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

@Component({
  selector: 'app-fees-sheet',
  imports: [Sheet],
  template: `
    <app-sheet
      heading="Taxa, couvert e desconto"
      [failure]="complaint() ?? store.failure()"
      (closed)="closed.emit()"
    >
      <form (submit)="save($event)">
        <div class="amounts">
          <label class="field">
            <span>Serviço (%)</span>
            <input
              #serviceField
              required
              inputmode="numeric"
              autocomplete="off"
              [value]="service()"
              (input)="service.set(serviceField.value)"
            />
          </label>
          <label class="field">
            <span>Couvert por pessoa</span>
            <input
              #coverField
              required
              inputmode="decimal"
              autocomplete="off"
              [value]="cover()"
              (input)="cover.set(coverField.value)"
            />
          </label>
          <label class="field">
            <span>Desconto na conta</span>
            <input
              #discountField
              required
              inputmode="decimal"
              autocomplete="off"
              [value]="discount()"
              (input)="discount.set(discountField.value)"
            />
          </label>
        </div>
        <p>Couvert é igual para todos. O desconto se divide na proporção do que cada um consumiu.</p>
        <button class="button" [disabled]="store.busy()">Salvar taxas</button>
      </form>
      <fieldset>
        <legend>Quem paga o serviço?</legend>
        <p>A taxa é opcional por lei. Desmarcar aqui já vale na hora.</p>
        @for (person of bill().people; track person.id) {
          <label>
            <input
              #paysField
              type="checkbox"
              [checked]="person.paysService"
              [disabled]="store.busy()"
              (change)="store.updatePerson(person.id, { paysService: paysField.checked })"
            />
            <span>{{ person.name }}</span>
          </label>
        }
      </fieldset>
    </app-sheet>
  `,
  styles: `
    form {
      display: grid;
      gap: 16px;
      justify-items: start;
    }
    .amounts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
      gap: 14px;
      align-items: end;
      width: 100%;
    }
    p {
      color: var(--ink-soft);
      font-size: 1rem;
    }
    fieldset {
      margin-top: 28px;
    }
    fieldset label {
      display: flex;
      gap: 12px;
      align-items: center;
      min-height: 48px;
      border-bottom: 1px solid var(--rule);
    }
    fieldset span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeesSheet {
  readonly bill = input.required<Bill>();
  readonly closed = output();

  protected readonly store = inject(BillStore);
  private readonly servicePercent = computed(() => this.bill().servicePercent);
  private readonly coverCents = computed(() => this.bill().coverCents);
  private readonly discountCents = computed(() => this.bill().discountCents);
  protected readonly service = linkedSignal(() => String(this.servicePercent()));
  protected readonly cover = linkedSignal(() => centsToField(this.coverCents()));
  protected readonly discount = linkedSignal(() => centsToField(this.discountCents()));
  protected readonly complaint = signal<string | null>(null);
  private readonly sheet = viewChild.required(Sheet);

  protected save(event: Event): void {
    event.preventDefault();
    const service = this.service().trim();
    const [coverCents, discountCents] = [parseCents(this.cover()), parseCents(this.discount())];
    if (!/^\d{1,3}$/.test(service) || coverCents === null || discountCents === null) {
      this.complaint.set('Escreva a taxa como 10 e os valores como 14,90.');
      return;
    }
    this.complaint.set(null);
    this.store.changeFees({ servicePercent: Number(service), coverCents, discountCents }, () =>
      this.sheet().dismiss(),
    );
  }
}
