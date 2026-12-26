import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { type ArgumentsHost, type INestApplication, Logger } from '@nestjs/common';
import { DrizzleQueryError, eq } from 'drizzle-orm';
import type { BillView, PersonView } from './bills/bill-store.js';
import type { OpenedBill } from './bills/bills.service.js';
import type { PixCharge } from './bills/payments.service.js';

process.env.DATABASE_URL = 'pglite:memory://';
const { createApp } = await import('./app.js');
const { BillsService } = await import('./bills/bills.service.js');
const { BillStore } = await import('./bills/bill-store.js');
const { HttpErrorFilter } = await import('./common/http-error.filter.js');
const { hashSecret } = await import('./common/secret.js');
const { DATABASE } = await import('./db/database.js');
const { bills, people } = await import('./db/schema.js');

let app: INestApplication;

const address = (path: string) =>
  `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/bills${path}`;

function call(method: string, path: string, body?: unknown, seat?: string): Promise<Response> {
  return fetch(address(path), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(seat && { 'X-Seat': seat }) },
  });
}

async function json<T = BillView>(response: Promise<Response>, status = 200): Promise<T> {
  const result = await response;
  assert.equal(result.status, status, await result.clone().text());
  return (await result.json()) as T;
}

async function refused(response: Promise<Response>, status: number, message: RegExp): Promise<void> {
  assert.match((await json<{ message: string }>(response, status)).message, message);
}

const open = (...names: string[]): Promise<OpenedBill> =>
  app.get(BillsService).open({ name: 'Mesa de teste', people: names });

const named = (bill: BillView, name: string): PersonView => {
  const person = bill.people.find((candidate) => candidate.name === name);
  assert.ok(person, `${name} não está na mesa`);
  return person;
};

const item = (changes = {}) => ({
  kind: 'fritas',
  name: 'Fritas',
  unitCents: 3000,
  quantity: 1,
  split: 'equal',
  shares: [],
  ...changes,
});

const everyone = (bill: BillView) => bill.people.map(({ id }) => ({ personId: id, units: 1 }));

async function closedBill() {
  const { secret, token } = await open('Ana', 'Beto', 'Caio');
  const bill = await json(call('GET', `/${secret}`));
  const caio = named(bill, 'Caio');
  await json(call('PATCH', `/${secret}/fees`, { servicePercent: 0 }));
  await json(call('POST', `/${secret}/items`, item({ shares: everyone(bill) })), 201);
  await json(call('POST', `/${secret}/payments`, { personId: caio.id, amountCents: 3000 }), 201);
  const seat = await json<{ token: string }>(call('POST', `/${secret}/people/${caio.id}/seat`), 201);
  const closed = await json(call('PUT', `/${secret}/closing`));
  const mine = closed.transfers.find(({ fromId }) => fromId === named(bill, 'Ana').id);
  assert.ok(mine);
  return { secret, ana: token, caio: seat.token, caioId: caio.id, transferId: mine.id, closed };
}

before(async () => {
  app = await createApp();
  await app.listen(0);
});

after(() => app.close());

test('quem abre a mesa já senta, e o link não fica no banco', async () => {
  const opened = await json<OpenedBill>(
    call('POST', '', { name: ' Sexta ', people: ['Ana', 'Beto'] }),
    201,
  );
  assert.match(opened.secret, /^[\w-]{32}$/);
  const bill = await json(call('GET', `/${opened.secret}`));
  assert.equal(bill.name, 'Sexta');
  assert.deepEqual(
    bill.people.map(({ name, seated }) => [name, seated]),
    [
      ['Ana', true],
      ['Beto', false],
    ],
  );
  const rows = await app.get(DATABASE).select().from(bills);
  assert.ok(!JSON.stringify(rows).includes(opened.secret));
});

test('entrada inválida é recusada com a explicação', async () => {
  await refused(call('POST', '', { name: 'Sexta', people: ['Ana', 'ana'] }), 400, /dois nomes iguais/);
  await refused(call('POST', '', { name: 'Sexta', people: ['A\u0000'] }), 400, /caractere inválido/);
  const { secret } = await open('Ana');
  await refused(call('POST', `/${secret}/items`, item({ unitCents: 10.5 })), 400, /centavos inteiros/);
  await refused(
    call('POST', `/${secret}/items`, item({ shares: [{ personId: crypto.randomUUID(), units: 1 }] })),
    400,
    /já saiu da mesa/,
  );
  await refused(call('GET', '/nao-existe'), 404, /não existe/);
  await refused(call('POST', `/${secret}/people`, 'texto'), 400, /./);
});

test('duas pessoas marcando o mesmo item ao mesmo tempo ficam as duas', async () => {
  const { secret } = await open('Ana', 'Beto', 'Caio');
  const bill = await json(call('POST', `/${secret}/items`, item()), 201);
  const { id } = bill.items[0]!;
  await Promise.all(bill.people.map((person) => json(call('POST', `/${secret}/items/${id}/shares/${person.id}`), 201)));
  const [shared] = (await json(call('GET', `/${secret}`))).items;
  assert.deepEqual(
    shared?.shares.map(({ cents }) => cents),
    [1000, 1000, 1000],
  );
});

test('edição em cima de versão velha é recusada e não apaga o que o outro lançou', async () => {
  const { secret } = await open('Ana', 'Beto');
  const bill = await json(call('POST', `/${secret}/items`, item()), 201);
  const { id, version } = bill.items[0]!;
  await json(call('POST', `/${secret}/items/${id}/shares/${bill.people[1]!.id}`), 201);
  const edit = { version, item: item({ unitCents: 100 }) };
  await refused(call('PUT', `/${secret}/items/${id}`, edit), 409, /mexeu neste item/);
  await refused(call('DELETE', `/${secret}/items/${id}?version=${version}`), 409, /mexeu neste item/);
  const [kept] = (await json(call('GET', `/${secret}`))).items;
  assert.equal(kept?.shares.length, 1);
  const saved = await json(call('PUT', `/${secret}/items/${id}`, { ...edit, version: kept?.version }));
  assert.equal(saved.items[0]?.unitCents, 100);
});

test('arrastar item contado soma uma unidade por vez até acabar', async () => {
  const { secret } = await open('Ana', 'Beto');
  const beers = item({ kind: 'garrafa', name: 'Cerveja', quantity: 2, split: 'units' });
  const bill = await json(call('POST', `/${secret}/items`, beers), 201);
  const path = `/${secret}/items/${bill.items[0]!.id}/shares/${bill.people[0]!.id}`;
  await json(call('POST', path), 201);
  const full = await json(call('POST', path), 201);
  assert.equal(full.items[0]?.shares[0]?.units, 2);
  await refused(call('POST', path), 409, /já têm dono/);
});

test('uma mesa não alcança item, pessoa nem pagamento de outra', async () => {
  const mine = await open('Ana', 'Beto');
  const other = await open('Zé');
  const bill = await json(call('POST', `/${mine.secret}/items`, item()), 201);
  const paid = await json(
    call('POST', `/${mine.secret}/payments`, { personId: bill.people[0]!.id, amountCents: 100 }),
    201,
  );
  const { id } = bill.items[0]!;
  const from = `/${other.secret}`;
  await refused(call('PUT', `${from}/items/${id}`, { version: 1, item: item() }), 404, /já saiu/);
  await refused(call('DELETE', `${from}/items/${id}?version=1`), 404, /já saiu/);
  await refused(call('POST', `${from}/items/${id}/shares/${other.personId}`), 404, /já saiu/);
  await refused(call('PATCH', `${from}/people/${bill.people[0]!.id}`, { name: 'X' }), 404, /já saiu/);
  await refused(call('DELETE', `${from}/people/${bill.people[1]!.id}`), 404, /já saiu/);
  await refused(call('POST', `${from}/people/${bill.people[1]!.id}/seat`), 404, /já saiu/);
  await refused(call('DELETE', `${from}/payments/${paid.payments[0]!.id}`), 404, /já foi apagado/);
});

test('lugar ocupado não é tomado, e só quem abriu a mesa libera o dos outros', async () => {
  const { secret, token, personId } = await open('Ana', 'Beto');
  const beto = named(await json(call('GET', `/${secret}`)), 'Beto');
  const seat = await json<{ token: string }>(call('POST', `/${secret}/people/${beto.id}/seat`), 201);
  await refused(call('POST', `/${secret}/people/${beto.id}/seat`), 409, /outro aparelho/);
  await refused(call('DELETE', `/${secret}/people/${personId}/seat`, undefined, seat.token), 403, /quem abriu/);
  const freed = await json(call('DELETE', `/${secret}/people/${beto.id}/seat`, undefined, token));
  assert.equal(named(freed, 'Beto').seated, false);
  await refused(call('DELETE', `/${secret}/people/${beto.id}/seat`, undefined, seat.token), 403, /quem é você/);
});

test('a conta só fecha com tudo dividido e o bar pago, e fechada não muda', async () => {
  const { secret } = await open('Ana', 'Beto');
  await refused(call('PUT', `/${secret}/closing`), 409, /ao menos um item/);
  const bill = await json(call('POST', `/${secret}/items`, item()), 201);
  await refused(call('PUT', `/${secret}/closing`), 409, /sem dono/);
  const { id } = bill.items[0]!;
  await json(call('PUT', `/${secret}/items/${id}`, { version: 1, item: item({ shares: everyone(bill) }) }));
  await refused(call('PUT', `/${secret}/closing`), 409, /não bate/);
  await json(call('POST', `/${secret}/payments`, { personId: bill.people[0]!.id, amountCents: 3300 }), 201);
  const closed = await json(call('PUT', `/${secret}/closing`));
  assert.deepEqual(
    closed.transfers.map(({ fromId, amountCents, paid }) => [fromId, amountCents, paid]),
    [[bill.people[1]!.id, 1650, false]],
  );
  await refused(call('POST', `/${secret}/items`, item()), 409, /está fechada/);
  const reopened = await json(call('DELETE', `/${secret}/closing`));
  assert.deepEqual([reopened.closed, reopened.transfers], [false, []]);
});

test('a chave Pix só chega a quem vai pagar', async () => {
  const { secret, ana, caio, caioId, transferId } = await closedBill();
  const pix = `/${secret}/transfers/${transferId}/pix`;
  await refused(call('GET', pix, undefined, ana), 409, /Caio ainda não informou/);
  const keyPath = `/${secret}/people/${caioId}/pix-key`;
  const key = { type: 'email', key: 'Caio@Example.com' };
  await refused(call('PUT', keyPath, key, ana), 403, /própria chave/);
  await refused(call('PUT', keyPath, { type: 'cpf', key: '123' }, caio), 400, /CPF não existe/);
  const saved = await json(call('PUT', keyPath, key, caio));
  assert.equal(named(saved, 'Caio').hasPixKey, true);
  assert.ok(!JSON.stringify(await json(call('GET', `/${secret}`))).includes('example.com'));

  const charge = await json<PixCharge>(call('GET', pix, undefined, ana));
  assert.equal(charge.key, 'caio@example.com');
  assert.match(charge.payload, /^000201.*0116caio@example\.com.*540510\.00.*5904Caio.*6304[0-9A-F]{4}$/);
  await refused(call('GET', pix, undefined, caio), 403, /quem vai pagar/);
  await refused(call('GET', pix), 403, /quem é você/);
});

test('só quem paga ou recebe marca como pago, e isso trava a reabertura', async () => {
  const { secret, ana, caioId, transferId, closed } = await closedBill();
  const beto = named(closed, 'Beto');
  const other = await json<{ token: string }>(call('POST', `/${secret}/people/${beto.id}/seat`), 201);
  const path = `/${secret}/transfers/${transferId}/paid`;
  await refused(call('PUT', path, { paid: true }, other.token), 403, /quem paga ou quem recebe/);
  const marked = await json(call('PUT', path, { paid: true }, ana));
  assert.equal(marked.transfers.find(({ id }) => id === transferId)?.paid, true);
  await refused(call('DELETE', `/${secret}/closing`), 409, /Desmarque/);
  assert.equal((await json(call('GET', `/${secret}`))).transfers.length, 2);
  await json(call('PUT', path, { paid: false }, ana));
  assert.equal((await json(call('DELETE', `/${secret}/closing`))).closed, false);
  assert.ok(caioId);
});

test('quem está com a mesa aberta recebe o lançamento dos outros na hora', async () => {
  const { secret } = await open('Ana', 'Beto');
  const other = await open('Zé');
  const abort = new AbortController();
  const stream = await fetch(address(`/${secret}/events`), { signal: abort.signal });
  assert.match(stream.headers.get('content-type') ?? '', /event-stream/);
  const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
  let received = '';
  const until = async (text: string) => {
    while (!received.includes(text)) received += (await reader.read()).value ?? '';
  };
  await until('Mesa de teste');
  await json(call('POST', `/${other.secret}/items`, item({ name: 'De outra mesa' })), 201);
  await json(call('POST', `/${secret}/items`, item({ name: 'Torresmo' })), 201);
  await until('Torresmo');
  assert.ok(!received.includes('De outra mesa'));
  abort.abort();
  await refused(call('GET', '/nao-existe/events'), 404, /não existe/);
});

test('mesa vencida some da leitura e é apagada com tudo dentro', async () => {
  const { secret, personId } = await open('Ana');
  const db = app.get(DATABASE);
  await db
    .update(bills)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(bills.secretHash, hashSecret(secret)));
  await refused(call('GET', `/${secret}`), 404, /apagada/);
  await refused(call('POST', `/${secret}/items`, item()), 404, /apagada/);
  await app.get(BillStore).deleteExpired();
  assert.deepEqual(await db.select().from(people).where(eq(people.id, personId)), []);
});

test('a mesa de exemplo fecha em poucas transferências depois dos dois passos que faltam', async () => {
  const { secret, token, personId } = await json<OpenedBill>(call('POST', '/example'), 201);
  let bill = await json(call('GET', `/${secret}`));
  const pending = bill.items.filter(({ unassignedCents }) => unassignedCents > 0);
  assert.equal(pending.length, 1);
  for (const { id } of bill.people) {
    bill = await json(call('POST', `/${secret}/items/${pending[0]!.id}/shares/${id}`), 201);
  }
  const amountCents = bill.totals.totalCents - bill.totals.paidCents;
  assert.ok(amountCents > 0);
  await json(call('POST', `/${secret}/payments`, { personId: bill.people[1]!.id, amountCents }), 201);
  const closed = await json(call('PUT', `/${secret}/closing`));
  assert.ok(closed.transfers.length < closed.people.length);
  const mine = closed.transfers.find(({ fromId }) => fromId === personId);
  assert.ok(mine, 'quem visita precisa ter um Pix para ver');
  await json<PixCharge>(call('GET', `/${secret}/transfers/${mine.id}/pix`, undefined, token));
});

test('erro inesperado vai para o log sem dado de ninguém', (context) => {
  const log = context.mock.method(Logger.prototype, 'error', () => undefined);
  const reply = context.mock.fn();
  const http = {
    getRequest: () => ({ method: 'POST', url: '/api/bills/segredo/people', route: { path: '/api/bills/:secret/people' } }),
    getResponse: () => ({ status: () => ({ json: reply }) }),
  };
  const cause = Object.assign(new Error('valor "Ana" inválido'), { code: '22P02' });
  new HttpErrorFilter().catch(
    new DrizzleQueryError('insert into people', ['Ana', '52998224725'], cause),
    { switchToHttp: () => http } as unknown as ArgumentsHost,
  );
  const logged = String(log.mock.calls[0]?.arguments[0]);
  assert.match(logged, /POST \/api\/bills\/:secret\/people: banco respondeu 22P02/);
  assert.doesNotMatch(logged, /Ana|529|segredo/);
  assert.equal((reply.mock.calls[0]?.arguments[0] as { statusCode: number }).statusCode, 500);
});

test('abrir mesa sem parar esbarra no limite', async () => {
  const attempts = await Promise.all(
    Array.from({ length: 21 }, async () => (await call('POST', '', { name: 'Mesa', people: ['Ana'] })).status),
  );
  assert.ok(attempts.includes(429));
});
