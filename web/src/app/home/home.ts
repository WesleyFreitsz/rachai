import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, type OnDestroy, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { finalize, type Observable, Subject, takeUntil } from 'rxjs';
import { errorMessage } from '../core/error-message';
import type { OpenedBill } from '../core/models';
import { keepSeat } from '../core/seats';
import { coasterUrl } from '../table/coaster-art';
import { type TableThing, TableTop } from '../table/table-top';

const MAX_PEOPLE = 20;
const FREE_SEATS = 5;

const seatId = (seat: number) => `lugar-${seat}`;

const things: TableThing[] = (
  ['refrigerante', 'copo', 'garrafa', 'espetinho', 'caipirinha', 'papelzinho', 'fritas'] as const
).map((kind) => ({
  id: kind,
  kind,
  name: '',
  loose: false,
  people: kind === 'fritas' ? [seatId(0), seatId(2), seatId(3)] : [],
}));

@Component({
  selector: 'app-home',
  imports: [RouterLink, TableTop],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home implements OnDestroy {
  protected readonly things = things;
  protected readonly maxPeople = MAX_PEOPLE;
  protected readonly title = signal('');
  protected readonly host = signal('');
  protected readonly guests = signal<string[]>([]);
  protected readonly guest = signal('');
  protected readonly opening = signal<'mine' | 'example' | null>(null);
  protected readonly failure = signal<string | null>(null);

  protected readonly seats = computed(() => {
    const names = [this.host().trim(), ...this.guests()];
    return Array.from({ length: Math.max(FREE_SEATS, names.length) }, (_, seat) => ({
      id: seatId(seat),
      design: seat,
      name: names[seat] ?? '',
      detail: '',
    }));
  });
  protected readonly seated = computed(() =>
    this.guests().map((name, index) => ({ name, art: coasterUrl(index + 1) })),
  );

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  protected seatGuest(): boolean {
    const name = this.guest().trim();
    if (!name) return true;
    const known = [this.host().trim(), ...this.guests()].map((other) => other.toLocaleLowerCase('pt-BR'));
    if (known.includes(name.toLocaleLowerCase('pt-BR'))) {
      this.failure.set(`Já tem ${name} na mesa. Acrescente um sobrenome ou apelido.`);
      return false;
    }
    this.failure.set(null);
    this.guests.update((guests) => [...guests, name]);
    this.guest.set('');
    return true;
  }

  protected confirmGuest(event: Event): void {
    event.preventDefault();
    this.seatGuest();
  }

  protected removeGuest(name: string): void {
    this.guests.update((guests) => guests.filter((guest) => guest !== name));
  }

  protected open(event: Event): void {
    event.preventDefault();
    if (!this.seatGuest()) return;
    const people = [this.host(), ...this.guests()];
    this.enter('mine', this.http.post<OpenedBill>('/api/bills', { name: this.title(), people }));
  }

  protected openExample(): void {
    this.enter('example', this.http.post<OpenedBill>('/api/bills/example', null));
  }

  private enter(which: 'mine' | 'example', request: Observable<OpenedBill>): void {
    this.opening.set(which);
    this.failure.set(null);
    request
      .pipe(
        finalize(() => this.opening.set(null)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: ({ secret, personId, token }) => {
          keepSeat(secret, { personId, token });
          void this.router.navigate(['/mesa', secret]);
        },
        error: (error: unknown) => this.failure.set(errorMessage(error)),
      });
  }
}
