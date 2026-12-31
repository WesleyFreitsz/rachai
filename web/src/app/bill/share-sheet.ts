import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { Bill } from '../core/models';
import { CopyButton } from '../shared/copy-button';
import { Qr } from '../shared/qr';
import { Sheet } from '../shared/sheet';

@Component({
  selector: 'app-share-sheet',
  imports: [CopyButton, Qr, Sheet],
  template: `
    <app-sheet heading="Chamar para a mesa" (closed)="closed.emit()">
      <p>Aponte a câmera ou mande o link. Quem abre escolhe o próprio nome e já pode lançar.</p>
      <app-qr [text]="link()" [label]="'QR com o link da mesa ' + bill().name" />
      <app-copy-button action="Copiar link" label="Link da mesa" [text]="link()" />
      <p class="soft">Quem tem o link mexe na mesa. Mande só para quem está nela.</p>
    </app-sheet>
  `,
  styles: `
    app-qr {
      display: block;
      width: min(100%, 15rem);
      margin: 18px auto;
      box-shadow: 4px 8px 14px rgb(58 34 14 / 40%);
    }
    .soft {
      margin-top: 14px;
      color: var(--ink-soft);
      font-size: 1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareSheet {
  readonly bill = input.required<Bill>();
  readonly secret = input.required<string>();
  readonly closed = output();

  protected readonly link = computed(() => `${location.origin}/mesa/${this.secret()}`);
}
