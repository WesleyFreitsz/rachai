import { z } from 'zod';
import { normalizePixKey, pixKeyTypes } from './pix.js';
import { splitModes } from './summary.js';

export const itemKinds = [
  'garrafa',
  'copo',
  'fritas',
  'espetinho',
  'refrigerante',
  'caipirinha',
  'papelzinho',
] as const;
export type ItemKind = (typeof itemKinds)[number];

export const MAX_PEOPLE = 20;
export const MAX_ITEMS = 100;
export const MAX_PAYMENTS = 50;

const label = (missing: string, limit: number) =>
  z
    .string(missing)
    .trim()
    .min(1, missing)
    .max(limit, `Use até ${limit} caracteres.`)
    .regex(/^\P{Cc}*$/u, 'Há um caractere inválido no texto.');

const cents = (limit: number, message: string) =>
  z.int('O valor precisa ser em centavos inteiros.').min(0, message).max(limit, message);

const personName = label('Diga o nome da pessoa.', 24);

export const idSchema = z.uuid('Endereço inválido.');
export const versionSchema = z.coerce.number().int().positive();

export const openBillSchema = z.object({
  name: label('Dê um nome para a mesa.', 40),
  people: z
    .array(personName)
    .min(1, 'Diga quem está na mesa.')
    .max(MAX_PEOPLE, `Cabem até ${MAX_PEOPLE} pessoas na mesa.`)
    .refine(
      (names) => new Set(names.map((name) => name.toLocaleLowerCase('pt-BR'))).size === names.length,
      'Há dois nomes iguais. Acrescente um sobrenome ou apelido.',
    ),
});
export type OpenBill = z.infer<typeof openBillSchema>;

export const feesSchema = z
  .object({
    servicePercent: z
      .int('A taxa de serviço é um número inteiro.')
      .min(0, 'A taxa de serviço não pode ser negativa.')
      .max(30, 'A taxa de serviço vai até 30%.'),
    coverCents: cents(100_000, 'O couvert vai até R$ 1.000 por pessoa.'),
    discountCents: cents(10_000_000, 'O desconto vai até R$ 100.000.'),
  })
  .partial()
  .refine((fees) => Object.keys(fees).length > 0, 'Diga o que mudar.');
export type Fees = z.infer<typeof feesSchema>;

export const newPersonSchema = z.object({ name: personName });
export type NewPerson = z.infer<typeof newPersonSchema>;

export const personChangesSchema = z
  .object({ name: personName, paysService: z.boolean() })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Diga o que mudar.');
export type PersonChanges = z.infer<typeof personChangesSchema>;

const invalidKeyMessages = {
  cpf: 'Este CPF não existe. Confira os números.',
  phone: 'Escreva o telefone com DDD, como 43 99999-1234.',
  email: 'Este e-mail não parece completo.',
  random: 'A chave aleatória tem 32 letras e números separados por traços.',
};

export const pixKeySchema = z
  .object({
    type: z.enum(pixKeyTypes, 'Escolha o tipo da chave.'),
    key: z.string('Escreva a chave.').max(120, 'Esta chave é longa demais.'),
  })
  .transform(({ type, key }, context) => {
    const normalized = normalizePixKey(type, key);
    if (normalized) return { type, key: normalized };
    context.addIssue({ code: 'custom', message: invalidKeyMessages[type] });
    return z.NEVER;
  });
export type PixKey = z.infer<typeof pixKeySchema>;

export const itemSchema = z
  .object({
    kind: z.enum(itemKinds, 'Escolha o que é.'),
    name: label('Diga o que foi pedido.', 40),
    unitCents: cents(1_000_000, 'O preço vai de um centavo a R$ 10.000.').min(
      1,
      'O preço vai de um centavo a R$ 10.000.',
    ),
    quantity: z
      .int('A quantidade é um número inteiro.')
      .min(1, 'A quantidade começa em 1.')
      .max(99, 'A quantidade vai até 99.'),
    split: z.enum(splitModes, 'Escolha como dividir.'),
    shares: z
      .array(z.object({ personId: idSchema, units: z.int().min(1).max(99) }))
      .max(MAX_PEOPLE)
      .refine(
        (shares) => new Set(shares.map(({ personId }) => personId)).size === shares.length,
        'A mesma pessoa apareceu duas vezes.',
      ),
  })
  .refine(
    ({ split, quantity, shares }) =>
      split === 'equal' || shares.reduce((sum, { units }) => sum + units, 0) <= quantity,
    'Foram marcadas mais unidades do que as pedidas.',
  );
export type ItemInput = z.infer<typeof itemSchema>;

export const itemEditSchema = z.object({ version: z.int().positive(), item: itemSchema });
export type ItemEdit = z.infer<typeof itemEditSchema>;

export const paymentSchema = z.object({
  personId: idSchema,
  amountCents: cents(100_000_000, 'O pagamento vai de um centavo a R$ 1 milhão.').min(
    1,
    'O pagamento vai de um centavo a R$ 1 milhão.',
  ),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const paidSchema = z.object({ paid: z.boolean() });
