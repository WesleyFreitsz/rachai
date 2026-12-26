export const pixKeyTypes = ['cpf', 'phone', 'email', 'random'] as const;
export type PixKeyType = (typeof pixKeyTypes)[number];

const DDD = /^[1-9][1-9]$/;
const EMAIL = /^[a-z0-9.!#$&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function isCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  return [9, 10].every((length) => {
    const sum = [...digits.slice(0, length)].reduce(
      (acc, digit, index) => acc + Number(digit) * (length + 1 - index),
      0,
    );
    return ((sum * 10) % 11) % 10 === Number(digits[length]);
  });
}

function normalizePhone(value: string): string | null {
  const national = value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  const isMobile = national.length === 11 && national[2] === '9';
  const isLandline = national.length === 10 && /[2-5]/.test(national[2] ?? '');
  return DDD.test(national.slice(0, 2)) && (isMobile || isLandline) ? `+55${national}` : null;
}

export function normalizePixKey(type: PixKeyType, value: string): string | null {
  const text = value.trim().toLowerCase();
  switch (type) {
    case 'cpf': {
      const digits = text.replace(/[.\-\s]/g, '');
      return isCpf(digits) ? digits : null;
    }
    case 'phone':
      return /^[\d\s()+-]+$/.test(text) ? normalizePhone(text) : null;
    case 'email':
      return text.length <= 77 && EMAIL.test(text) ? text : null;
    case 'random':
      return UUID.test(text) ? text : null;
  }
}

export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

function plainText(text: string, limit: number): string {
  return text
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit)
    .trim();
}

export function pixPayload(charge: { key: string; receiver: string; cents: number }): string {
  const reais = Math.floor(charge.cents / 100);
  const amount = `${reais}.${String(charge.cents % 100).padStart(2, '0')}`;
  const body = [
    field('00', '01'),
    field('26', field('00', 'br.gov.bcb.pix') + field('01', charge.key)),
    field('52', '0000'),
    field('53', '986'),
    field('54', amount),
    field('58', 'BR'),
    field('59', plainText(charge.receiver, 25) || 'RECEBEDOR'),
    field('60', 'BRASIL'),
    field('62', field('05', '***')),
    '6304',
  ].join('');
  return body + crc16(body);
}
