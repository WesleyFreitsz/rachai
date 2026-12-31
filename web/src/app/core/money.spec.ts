import { centsToField, parseCents } from './money';

describe('parseCents', () => {
  it.each([
    ['14,90', 1490],
    ['14,9', 1490],
    ['14.90', 1490],
    ['R$ 1.234,56', 123456],
    ['1.234', 123400],
    ['7', 700],
    ['0,29', 29],
  ])('lê %s como %i centavos', (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  it.each(['', 'abc', '14,901', '-5', '1,2,3', '12.34.56'])('recusa "%s"', (text) => {
    expect(parseCents(text)).toBeNull();
  });

  it('volta ao mesmo valor depois de escrito no campo', () => {
    for (const cents of [1, 29, 100, 1490, 123456]) expect(parseCents(centsToField(cents))).toBe(cents);
  });
});
