import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { computed, inject, Injectable, linkedSignal, type OnDestroy, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { EMPTY, filter, finalize, Observable, retry, Subject, switchMap, takeUntil, timer } from 'rxjs';
import { errorMessage } from './error-message';
import type { Bill, ItemInput, PixKeyType } from './models';
import { keepSeat, readSeat, type Seat } from './seats';

const RECONNECT_MS = 4000;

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
  readonly gone = computed(() => {
    const error = this.loaded.error();
    return error instanceof HttpErrorResponse && error.status === 404;
  });
  readonly me = computed(
    () => this.bill()?.people.find(({ id, seated }) => seated && id === this.seat()?.personId) ?? null,
  );

  private readonly http = inject(HttpClient);
  private readonly destroy$ = new Subject<void>();
  private readonly latest = linkedSignal<string, Bill | null>({
    source: this.secret,
    computation: () => null,
  });

  constructor() {
    toObservable(this.secret)
      .pipe(
        filter((secret) => secret !== ''),
        switchMap(() =>
          this.listen().pipe(retry({ delay: () => (this.gone() ? EMPTY : timer(RECONNECT_MS)) })),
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
    this.run(
      this.http.post<{ token: string }>(this.address(`/people/${personId}/seat`), null),
      ({ token }) => {
        this.sit({ personId, token });
      },
    );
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
      .subscribe({ next: done, error: (error: unknown) => this.failure.set(errorMessage(error)) });
  }

  private accept(bill: Bill): void {
    if (bill.revision >= (this.latest()?.revision ?? -1)) this.latest.set(bill);
  }

  private sit(seat: Seat | null): void {
    keepSeat(this.secret(), seat);
    this.seat.set(seat);
  }

  private listen(): Observable<Bill> {
    return new Observable((subscriber) => {
      const source = new EventSource(this.address('/events'));
      source.onopen = () => this.online.set(true);
      source.onerror = () => {
        this.online.set(false);
        if (source.readyState === EventSource.CLOSED)
          subscriber.error(new Error('A mesa parou de responder.'));
      };
      source.onmessage = ({ data }: MessageEvent<string>) => subscriber.next(JSON.parse(data) as Bill);
      return () => source.close();
    });
  }
}
