import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

@Component({
  selector: 'app-sheet',
  template: `
    <dialog #dialog [attr.aria-label]="heading()" (close)="closed.emit()" (cancel)="keep($event)">
      <header>
        <h2>{{ heading() }}</h2>
        @if (dismissible()) {
          <button type="button" class="button quiet" (click)="dismiss()">Fechar</button>
        }
      </header>
      <ng-content />
      @if (failure(); as message) {
        <p class="failure" role="alert">{{ message }}</p>
      }
    </dialog>
  `,
  styles: `
    dialog {
      width: min(36rem, 100vw - 24px);
      max-width: none;
      max-height: calc(100dvh - 32px);
      margin: auto;
      padding: 22px clamp(16px, 4vw, 30px) 28px;
      overflow: auto;
      overscroll-behavior: contain;
      border: 0;
      border-radius: 3px;
      background: var(--fibers), linear-gradient(168deg, #fbf3dd, var(--paper) 46%, #e6d3a6);
      box-shadow:
        inset 0 1px 0 #fffdf4,
        0 2px 0 #b89a66,
        18px 34px 60px rgb(6 2 0 / 70%);
      color: var(--ink);
    }
    dialog::backdrop {
      background: rgb(9 5 3 / 72%);
    }
    @media (prefers-reduced-motion: no-preference) {
      dialog[open] {
        animation: land 380ms var(--ease);
      }
      dialog[open]::backdrop {
        animation: dim 240ms var(--ease);
      }
    }
    header {
      display: flex;
      gap: 16px;
      align-items: start;
      justify-content: space-between;
      margin-bottom: 18px;
    }
    h2 {
      font-size: clamp(1.9rem, 5vw, 2.4rem);
      overflow-wrap: anywhere;
    }
    .failure {
      margin-top: 18px;
    }
    @keyframes land {
      from {
        opacity: 0;
        transform: translateY(-26px) rotate(-1.2deg);
      }
    }
    @keyframes dim {
      from {
        opacity: 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sheet {
  readonly heading = input.required<string>();
  readonly failure = input<string | null>(null);
  readonly dismissible = input(true);
  readonly closed = output();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  dismiss(): void {
    this.dialog().nativeElement.close();
  }

  protected keep(event: Event): void {
    if (!this.dismissible()) event.preventDefault();
  }
}
