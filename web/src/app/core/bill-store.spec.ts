import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { bill, item } from '../testing/bills';
import { BillStore } from './bill-store';
import { keepSeat } from './seats';

class FakeEventSource {
  static readonly CLOSED = 2;
  static opened: FakeEventSource[] = [];
  readyState = 1;
  onopen?: () => void;
  onerror?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor(readonly url: string) {
    FakeEventSource.opened.push(this);
  }
  close(): void {
    this.readyState = 2;
  }
}

describe('BillStore', () => {
  let store: BillStore;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    FakeEventSource.opened = [];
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const receive = (revision: number, name: string) =>
    FakeEventSource.opened.at(-1)?.onmessage?.({ data: JSON.stringify(bill({ revision, name })) });

  it('resposta atrasada não apaga o que outra pessoa lançou depois', () => {
    store.assignItem('fritas', 'Ana', '');
    receive(5, 'mais nova');
    http.expectOne('/api/bills/segredo/items/fritas/shares/Ana').flush(bill({ revision: 4, name: 'velha' }));
    expect(store.bill()?.name).toBe('mais nova');
    expect(store.me()?.id).toBe('Ana');
  });

  it('manda o lugar de quem pede e mostra a recusa da API', () => {
    const done = vi.fn();
    store.editItem('fritas', 1, item(), done);
    const request = http.expectOne('/api/bills/segredo/items/fritas');
    expect(request.request.headers.get('X-Seat')).toBe('lugar-da-ana');
    request.flush({ message: 'Alguém mexeu neste item.' }, { status: 409, statusText: 'Conflict' });
    expect(store.failure()).toBe('Alguém mexeu neste item.');
    expect(store.busy()).toBe(false);
    expect(done).not.toHaveBeenCalled();
  });

  it('volta a escutar a mesa quando o servidor derruba a conexão', () => {
    vi.useFakeTimers();
    const [source] = FakeEventSource.opened;
    source.readyState = FakeEventSource.CLOSED;
    source.onerror?.();
    expect(store.online()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(FakeEventSource.opened).toHaveLength(2);
    FakeEventSource.opened[1].onopen?.();
    receive(9, 'de volta');
    expect(store.online()).toBe(true);
    expect(store.bill()?.name).toBe('de volta');
  });
});
