import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { bill, item } from '../testing/bills';
import { BillStore } from './bill-store';
import { keepSeat } from './seats';

const ADDRESS = '/api/bills/segredo';
const CHECK_MS = 3000;

describe('BillStore', () => {
  let store: BillStore;
  let http: HttpTestingController;
  const hidden = vi.spyOn(document, 'hidden', 'get');

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
    hidden.mockReturnValue(false);
    localStorage.clear();
    keepSeat('segredo', { personId: 'Ana', token: 'lugar-da-ana' });
    TestBed.configureTestingModule({
      providers: [BillStore, provideHttpClient(), provideHttpClientTesting()],
    });
    store = TestBed.inject(BillStore);
    http = TestBed.inject(HttpTestingController);
    store.secret.set('segredo');
    TestBed.tick();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('busca o que outra pessoa lançou, e só quando a revisão andou', () => {
    vi.advanceTimersByTime(CHECK_MS);
    http.expectOne(`${ADDRESS}/revision`).flush({ revision: 5 });
    http
      .match(ADDRESS)
      .at(-1)
      ?.flush(bill({ revision: 5, name: 'mais nova' }));
    expect(store.bill()?.name).toBe('mais nova');

    vi.advanceTimersByTime(CHECK_MS);
    http.expectOne(`${ADDRESS}/revision`).flush({ revision: 5 });
    expect(http.match(ADDRESS)).toHaveLength(0);
  });

  it('não pergunta com a aba escondida e pergunta na hora em que ela volta', () => {
    hidden.mockReturnValue(true);
    vi.advanceTimersByTime(10 * CHECK_MS);
    http.expectNone(`${ADDRESS}/revision`);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne(`${ADDRESS}/revision`);
  });

  it('avisa que caiu, tenta de novo e volta sozinho', () => {
    vi.advanceTimersByTime(CHECK_MS);
    http.expectOne(`${ADDRESS}/revision`).error(new ProgressEvent('error'));
    expect(store.online()).toBe(false);
    vi.advanceTimersByTime(CHECK_MS);
    http.expectOne(`${ADDRESS}/revision`).flush({ revision: 0 });
    expect(store.online()).toBe(true);
  });

  it('recolhe a mesa que venceu com a página aberta e para de perguntar', () => {
    vi.advanceTimersByTime(CHECK_MS);
    http
      .expectOne(`${ADDRESS}/revision`)
      .flush({ message: 'Esta mesa não existe.' }, { status: 404, statusText: 'Not Found' });
    expect(store.gone()).toBe(true);
    vi.advanceTimersByTime(CHECK_MS);
    http.expectNone(`${ADDRESS}/revision`);
  });

  it('resposta atrasada não apaga o que outra pessoa lançou depois', () => {
    store.assignItem('fritas', 'Ana', '');
    store.addPerson('Caio', () => undefined);
    http.expectOne(`${ADDRESS}/people`).flush(bill({ revision: 5, name: 'mais nova' }));
    http.expectOne(`${ADDRESS}/items/fritas/shares/Ana`).flush(bill({ revision: 4, name: 'velha' }));
    expect(store.bill()?.name).toBe('mais nova');
    expect(store.me()?.id).toBe('Ana');
  });

  it('manda o lugar de quem pede, mostra a recusa da API e já busca a versão nova', () => {
    const done = vi.fn();
    store.editItem('fritas', 1, item(), done);
    const request = http.expectOne(`${ADDRESS}/items/fritas`);
    expect(request.request.headers.get('X-Seat')).toBe('lugar-da-ana');
    request.flush({ message: 'Alguém mexeu neste item.' }, { status: 409, statusText: 'Conflict' });
    expect(store.failure()).toBe('Alguém mexeu neste item.');
    expect(store.busy()).toBe(false);
    expect(done).not.toHaveBeenCalled();
    http.expectOne(`${ADDRESS}/revision`);
  });

  it('guarda o lugar mesmo se a mesa não recarregar depois de sentar', () => {
    store.takeSeat('Beto');
    http.expectOne(`${ADDRESS}/people/Beto/seat`).flush({ token: 'lugar-do-beto' });
    http.match(ADDRESS).at(-1)?.error(new ProgressEvent('error'));
    expect(store.seat()).toEqual({ personId: 'Beto', token: 'lugar-do-beto' });
  });
});
