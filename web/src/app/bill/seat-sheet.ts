import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { BillStore } from '../core/bill-store';
import type { Bill } from '../core/models';
import { Sheet } from '../shared/sheet';
import { coasterUrl } from '../table/coaster-art';

@Component({
  selector: 'app-seat-sheet',
  imports: [Sheet],
  template: `
    <app-sheet
      heading="Quem é você na mesa?"
      dismissLabel="Só olhar"
      [failure]="store.failure()"
      (closed)="closed.emit()"
    >
      <ul class="plain-list">
        @for (person of people(); track person.id) {
          <li>
            <button
              type="button"
              class="button quiet"
              [disabled]="person.seated || store.busy()"
              (click)="store.takeSeat(person.id)"
            >
              <img [src]="person.art" width="52" height="52" alt="" />
              <span>
                {{ person.name }}
                @if (person.seated) {
                  <small>já está em outro aparelho</small>
                }
              </span>
            </button>
          </li>
        }
      </ul>
      @if (!bill().closed) {
        <form (submit)="join($event)">
          <label class="field">
            <span>Não está na lista?</span>
            <input
              #nameField
              required
              maxlength="24"
              autocomplete="given-name"
              placeholder="Seu nome"
              [value]="name()"
              (input)="name.set(nameField.value)"
            />
          </label>
          <button class="button" [disabled]="store.busy()">Sentar</button>
        </form>
      }
      @if (opener(); as name) {
        <p class="hint">Trocou de aparelho? Peça a {{ name }}, que abriu a mesa, para liberar o seu lugar.</p>
      }
    </app-sheet>
  `,
  styles: `
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 13.5rem), 1fr));
      gap: 12px;
    }
    li .button {
      gap: 14px;
      justify-content: start;
      width: 100%;
      min-height: 72px;
      padding: 8px 12px;
      text-align: left;
    }
    img {
      flex: none;
      border-radius: 50%;
      box-shadow: 1px 2px 3px rgb(58 34 14 / 45%);
    }
    span {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    small {
      display: block;
      font-weight: 400;
      font-size: 0.9375rem;
    }
    form {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 12px;
      align-items: end;
      margin-top: 22px;
    }
    .hint {
      margin-top: 18px;
      color: var(--ink-soft);
      font-size: 1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeatSheet {
  readonly bill = input.required<Bill>();
  readonly closed = output();

  protected readonly store = inject(BillStore);
  protected readonly name = signal('');
  protected readonly people = computed(() =>
    this.bill().people.map((person) => ({ ...person, art: coasterUrl(person.seat) })),
  );
  protected readonly opener = computed(() => this.bill().people.find(({ seat }) => seat === 0)?.name);

  protected join(event: Event): void {
    event.preventDefault();
    const name = this.name().trim();
    if (!name) return;
    this.store.addPerson(name, () => {
      const person = this.store.bill()?.people.find((candidate) => candidate.name === name);
      if (person) this.store.takeSeat(person.id);
    });
  }
}
