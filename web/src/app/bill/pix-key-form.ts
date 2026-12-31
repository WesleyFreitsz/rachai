import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { BillStore } from '../core/bill-store';
import { pixKeyTypes, type PixKeyType } from '../core/models';

const types = Object.entries(pixKeyTypes).map(([id, label]) => ({ id: id as PixKeyType, label }));

const examples: Record<PixKeyType, string> = {
  cpf: '000.000.000-00',
  phone: '43 99999-1234',
  email: 'voce@exemplo.com.br',
  random: '32 letras e números, com traços',
};

@Component({
  selector: 'app-pix-key-form',
  template: `
    <form (submit)="save($event)">
      <label class="field">
        <span>Tipo da chave</span>
        <select #typeField (change)="choose(typeField.value)">
          @for (option of types; track option.id) {
            <option [value]="option.id" [selected]="option.id === type()">{{ option.label }}</option>
          }
        </select>
      </label>
      <label class="field">
        <span>Sua chave Pix</span>
        <input
          #keyField
          required
          maxlength="120"
          autocomplete="off"
          spellcheck="false"
          [attr.inputmode]="type() === 'cpf' ? 'numeric' : type() === 'phone' ? 'tel' : 'email'"
          [placeholder]="examples[type()]"
          [value]="key()"
          (input)="key.set(keyField.value)"
        />
      </label>
      <button class="button" [disabled]="store.busy()">Guardar chave</button>
    </form>
    <p>Só quem vai pagar a você vê a chave. Ela some junto com a mesa.</p>
  `,
  styles: `
    form {
      display: grid;
      gap: 14px;
      align-items: end;
      margin-bottom: 10px;
    }
    .button {
      justify-self: start;
    }
    p {
      color: var(--ink-soft);
      font-size: 1rem;
    }
    @media (min-width: 34rem) {
      form {
        grid-template-columns: 10.5rem minmax(0, 1fr);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PixKeyForm {
  readonly saved = output();

  protected readonly store = inject(BillStore);
  protected readonly types = types;
  protected readonly examples = examples;
  protected readonly type = signal<PixKeyType>('cpf');
  protected readonly key = signal('');

  protected choose(type: string): void {
    this.type.set(types.find(({ id }) => id === type)?.id ?? 'cpf');
  }

  protected save(event: Event): void {
    event.preventDefault();
    this.store.savePixKey({ type: this.type(), key: this.key() }, () => this.saved.emit());
  }
}
