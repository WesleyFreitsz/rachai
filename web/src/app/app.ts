import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
    <footer>
      <p>O Rachaí não movimenta dinheiro: ele faz a conta e escreve o código Pix.</p>
      <p>Projeto de portfólio, sem fins comerciais.</p>
    </footer>
  `,
  styles: `
    footer {
      padding: 28px var(--gutter) 36px;
      background: var(--night);
      color: var(--on-night-soft);
      font-size: 1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
