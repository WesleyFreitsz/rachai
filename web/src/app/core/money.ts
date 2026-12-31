import { Pipe, type PipeTransform } from '@angular/core';

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatCents = (cents: number): string => reais.format(cents / 100);

export const centsToField = (cents: number): string =>
  `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;

export function parseCents(text: string): number | null {
  const amount = text.replace(/r\$|\s/gi, '');
  const match =
    /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(amount) ?? /^(\d+)\.(\d{1,2})$/.exec(amount);
  if (!match) return null;
  const [, whole, fraction = ''] = match;
  return Number(whole.replaceAll('.', '')) * 100 + Number(fraction.padEnd(2, '0'));
}

@Pipe({ name: 'cents' })
export class CentsPipe implements PipeTransform {
  transform(cents: number): string {
    return formatCents(cents);
  }
}
