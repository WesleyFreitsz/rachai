import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <main class="lost">
      <div class="paper">
        <h1>Aqui não tem mesa</h1>
        <p>O endereço está errado ou a página mudou de lugar.</p>
        <a class="button" routerLink="/">Ir para o começo</a>
      </div>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {}
