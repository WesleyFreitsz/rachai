import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

@Component({
  selector: 'app-copy-button',
  template: `
    <button type="button" class="button" (click)="copy()">{{ copied() ? 'Copiado' : action() }}</button>
    <label class="field">
      <span>{{ label() }}</span>
      <input #field readonly [value]="text()" (focus)="field.select()" />
    </label>
    <p class="status" role="status">{{ message() }}</p>
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }
    .status:empty {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyButton {
  readonly text = input.required<string>();
  readonly label = input.required<string>();
  readonly action = input.required<string>();

  protected readonly copied = signal(false);
  protected readonly message = signal('');

  protected copy(): void {
    const failed = () =>
      this.message.set('Este navegador não deixou copiar. Selecione o texto e copie à mão.');
    if (!('clipboard' in navigator)) {
      failed();
      return;
    }
    navigator.clipboard.writeText(this.text()).then(() => {
      this.copied.set(true);
      this.message.set('Pronto, é só colar.');
    }, failed);
  }
}
