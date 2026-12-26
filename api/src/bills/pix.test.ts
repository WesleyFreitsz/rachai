import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc16, normalizePixKey, pixPayload } from './pix.js';

test('o CRC16 bate com o exemplo do manual do Banco Central', () => {
  const example =
    '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
  assert.equal(crc16(example), '1D3D');
  assert.equal(crc16('123456789'), '29B1');
});

test('monta o copia e cola com cada campo no lugar', () => {
  const payload = pixPayload({ key: 'bia@example.com', receiver: 'Beatriz Conceição', cents: 4207 });
  const body = payload.slice(0, -4);
  assert.equal(
    body,
    '00020126370014br.gov.bcb.pix0115bia@example.com520400005303986540542.075802BR5917Beatriz Conceicao6006BRASIL62070503***6304',
  );
  assert.equal(payload.slice(-4), crc16(body));
});

test('nome comprido ou sem letra latina ainda gera um código válido', () => {
  const long = pixPayload({ key: 'a@b.co', receiver: 'Maria Aparecida dos Santos Oliveira', cents: 5 });
  assert.match(long, /54040\.05/);
  assert.match(long, /5925Maria Aparecida dos Santo6006/);
  assert.match(pixPayload({ key: 'a@b.co', receiver: '山田', cents: 100 }), /5909RECEBEDOR6006/);
});

test('aceita só chave válida do tipo escolhido e guarda no formato do Pix', () => {
  assert.equal(normalizePixKey('cpf', '529.982.247-25'), '52998224725');
  assert.equal(normalizePixKey('cpf', '529.982.247-24'), null);
  assert.equal(normalizePixKey('cpf', '111.111.111-11'), null);
  assert.equal(normalizePixKey('phone', '(43) 99999-1234'), '+5543999991234');
  assert.equal(normalizePixKey('phone', '+55 55 99999-1234'), '+5555999991234');
  assert.equal(normalizePixKey('phone', '55 99999-1234'), '+5555999991234');
  assert.equal(normalizePixKey('phone', '99999-1234'), null);
  assert.equal(normalizePixKey('phone', '43 19999-1234'), null);
  assert.equal(normalizePixKey('email', ' Bia@Example.com '), 'bia@example.com');
  assert.equal(normalizePixKey('email', 'bia@example'), null);
  assert.equal(
    normalizePixKey('random', '123E4567-E12B-12D1-A456-426655440000'),
    '123e4567-e12b-12d1-a456-426655440000',
  );
  assert.equal(normalizePixKey('random', '123e4567'), null);
});
