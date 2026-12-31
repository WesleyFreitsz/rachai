export const itemKinds = {
  garrafa: 'Garrafa',
  copo: 'Copo',
  refrigerante: 'Refri',
  caipirinha: 'Drinque',
  fritas: 'Porção',
  espetinho: 'Espeto',
  papelzinho: 'Outro',
} as const;
export type ItemKind = keyof typeof itemKinds;

export const pixKeyTypes = {
  cpf: 'CPF',
  phone: 'Telefone',
  email: 'E-mail',
  random: 'Chave aleatória',
} as const;
export type PixKeyType = keyof typeof pixKeyTypes;

export type SplitMode = 'equal' | 'units';

export interface Share {
  personId: string;
  units: number;
  cents: number;
  extraCent: boolean;
}

export interface Item {
  id: string;
  version: number;
  kind: ItemKind;
  name: string;
  unitCents: number;
  quantity: number;
  split: SplitMode;
  totalCents: number;
  unassignedCents: number;
  shares: Share[];
}

export interface ItemInput {
  kind: ItemKind;
  name: string;
  unitCents: number;
  quantity: number;
  split: SplitMode;
  shares: { personId: string; units: number }[];
}

export interface Person {
  id: string;
  name: string;
  seat: number;
  paysService: boolean;
  seated: boolean;
  hasPixKey: boolean;
  consumptionCents: number;
  serviceCents: number;
  coverCents: number;
  discountCents: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  extraCents: number;
}

export interface Payment {
  id: string;
  personId: string;
  amountCents: number;
}

export interface Transfer {
  id: string;
  fromId: string;
  toId: string;
  amountCents: number;
  paid: boolean;
}

export interface Bill {
  name: string;
  example: boolean;
  revision: number;
  closed: boolean;
  expiresAt: string;
  servicePercent: number;
  coverCents: number;
  discountCents: number;
  people: Person[];
  items: Item[];
  payments: Payment[];
  transfers: Transfer[];
  totals: {
    consumptionCents: number;
    serviceCents: number;
    coverCents: number;
    discountCents: number;
    totalCents: number;
    paidCents: number;
    unassignedCents: number;
  };
}

export interface OpenedBill {
  secret: string;
  personId: string;
  token: string;
}

export interface PixCharge {
  payload: string;
  key: string;
  keyType: PixKeyType;
}
