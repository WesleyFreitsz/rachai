import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { computed, inject, Injectable, linkedSignal, type OnDestroy, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  catchError,
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  fromEvent,
  interval,
  merge,
  type Observable,
  Subject,
  switchMap,
  takeUntil,
  tap,
  timeout,
} from 'rxjs';
import { errorMessage } from './error-message';
import type { Bill, ItemInput, PixKeyType } from './models';
import { keepSeat, readSeat, type Seat } from './seats';

const CHECK_MS = 3000;
const CHECK_LIMIT_MS = 10_000;

const isMissing = (error: unknown) => error instanceof HttpErrorResponse && error.status === 404;

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

@Injectable()
export class BillStore implements OnDestroy {
  readonly secret = signal('');
  readonly busy = signal(false);
  readonly failure = signal<string | null>(null);
  readonly notice = signal<{ text: string } | null>(null);
  readonly online = signal(true);
  readonly seat = linkedSignal<Seat | null>(() => readSeat(this.secret()));

  readonly loaded = httpResource<Bill>(() => (this.secret() ? this.address('') : undefined));
  readonly bill = computed(() => {
    const [loaded, latest] = [this.loaded.hasValue() ? this.loaded.value() : null, this.latest()];
    return loaded && loaded.revision > (latest?.revision ?? -1) ? loaded : latest;
  });
  readonly gone = computed(() => this.expired() || isMissing(this.loaded.error()));
  readonly me = computed(
    () => this.bill()?.people.find(({ id, seated }) => seated && id === this.seat()?.personId) ?? null,
  );

  private readonly http = inject(HttpClient);
  private readonly destroy$ = new Subject<void>();
  private readonly refused$ = new Subject<void>();
  private readonly expired = linkedSignal({ source: this.secret, computation: () => false });
  private readonly latest = linkedSignal<string, Bill | null>({
    source: this.secret,
    computation: () => null,
  });

  constructor() {
    toObservable(this.secret)
      .pipe(
        filter((secret) => secret !== ''),
        switchMap(() =>
          merge(interval(CHECK_MS), fromEvent(document, 'visibilitychange'), this.refused$).pipe(
            filter(() => !document.hidden && !this.gone()),
            exhaustMap(() => this.check()),
          ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((bill) => this.accept(bill));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  address(path: string): string {
    return `/api/bills/${encodeURIComponent(this.secret())}${path}`;
  }

  headers(): Record<string, string> {
    const token = this.seat()?.token;
    return token ? { 'X-Seat': token } : {};
  }

  clearFailure(): void {
    this.failure.set(null);
  }

  addItem(item: ItemInput, done: () => void): void {
    this.change('POST', '/items', item, done, `${item.name} entrou na comanda.`);
  }

  editItem(id: string, version: number, item: ItemInput, done: () => void): void {
    this.change('PUT', `/items/${id}`, { version, item }, done, `${item.name} foi atualizado.`);
  }

  removeItem(id: string, version: number, done: () => void): void {
    this.change('DELETE', `/items/${id}?version=${version}`, null, done, 'Item tirado da comanda.');
  }

  assignItem(id: string, personId: string, notice: string): void {
    this.change('POST', `/items/${id}/shares/${personId}`, null, undefined, notice);
  }

  addPerson(name: string, done: () => void): void {
    this.change('POST', '/people', { name }, done, `${name} sentou à mesa.`);
  }

  updatePerson(id: string, changes: { name?: string; paysService?: boolean }): void {
    this.change('PATCH', `/people/${id}`, changes);
  }

  removePerson(id: string, done: () => void): void {
    this.change('DELETE', `/people/${id}`, null, done, 'Pessoa tirada da mesa.');
  }

  releaseSeat(id: string): void {
    this.change('DELETE', `/people/${id}/seat`, null);
    if (id === this.seat()?.personId) this.sit(null);
  }

  takeSeat(personId: string): void {
    const request = this.http.post<{ token: string }>(this.address(`/people/${personId}/seat`), null).pipe(
      tap(({ token }) => this.sit({ personId, token })),
      switchMap(() => this.http.get<Bill>(this.address(''))),
    );
    this.run(request, (bill) => this.accept(bill));
  }

  savePixKey(pix: { type: PixKeyType; key: string }, done: () => void): void {
    this.change('PUT', `/people/${this.seat()?.personId}/pix-key`, pix, done, 'Chave Pix guardada.');
  }

  removePixKey(): void {
    this.change('DELETE', `/people/${this.seat()?.personId}/pix-key`, null, undefined, 'Chave Pix apagada.');
  }

  changeFees(
    fees: Partial<Pick<Bill, 'servicePercent' | 'coverCents' | 'discountCents'>>,
    done: () => void,
  ): void {
    this.change('PATCH', '/fees', fees, done, 'Taxas atualizadas.');
  }

  addPayment(personId: string, amountCents: number, done: () => void): void {
    this.change('POST', '/payments', { personId, amountCents }, done, 'Pagamento registrado.');
  }

  removePayment(id: string): void {
    this.change('DELETE', `/payments/${id}`, null, undefined, 'Pagamento apagado.');
  }

  close(): void {
    this.change('PUT', '/closing', null, undefined, 'Conta fechada. Veja quem paga quem.');
  }

  reopen(): void {
    this.change('DELETE', '/closing', null, undefined, 'Conta reaberta.');
  }

  markPaid(id: string, paid: boolean): void {
    this.change('PUT', `/transfers/${id}/paid`, { paid });
  }

  private change(method: Method, path: string, body: unknown, done?: () => void, notice = ''): void {
    const request = this.http.request<Bill>(method, this.address(path), { body, headers: this.headers() });
    this.run(request, (bill) => {
      this.accept(bill);
      if (notice) this.notice.set({ text: notice });
      done?.();
    });
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    this.failure.set(null);
    request
      .pipe(
        finalize(() => this.busy.set(false)),
        takeUntil(this.destroy$),
      )
      .subscribe({
        next: done,
        error: (error: unknown) => {
          this.failure.set(errorMessage(error));
          this.refused$.next();
        },
      });
  }

  private accept(bill: Bill): void {
    if (bill.revision >= (this.latest()?.revision ?? -1)) this.latest.set(bill);
  }

  private sit(seat: Seat | null): void {
    keepSeat(this.secret(), seat);
    this.seat.set(seat);
  }

  private check(): Observable<Bill> {
    return this.http.get<{ revision: number }>(this.address('/revision')).pipe(
      tap(() => this.online.set(true)),
      switchMap(({ revision }) =>
        revision > (this.bill()?.revision ?? -1) ? this.http.get<Bill>(this.address('')) : EMPTY,
      ),
      timeout(CHECK_LIMIT_MS),
      catchError((error: unknown) => {
        if (isMissing(error)) this.expired.set(true);
        else this.online.set(false);
        return EMPTY;
      }),
    );
  }
}
