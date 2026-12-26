import { bigint, boolean, index, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { itemKinds } from '../bills/bills.schemas.js';
import { pixKeyTypes } from '../bills/pix.js';
import { splitModes } from '../bills/summary.js';

const moment = (name: string) => timestamp(name, { withTimezone: true, precision: 3 });
const cents = (name: string) => bigint(name, { mode: 'number' });

export const bills = pgTable(
  'bills',
  {
    id: uuid().primaryKey().defaultRandom(),
    secretHash: text('secret_hash').notNull().unique(),
    name: text().notNull(),
    example: boolean().notNull().default(false),
    revision: integer().notNull().default(0),
    servicePercent: integer('service_percent').notNull().default(10),
    coverCents: integer('cover_cents').notNull().default(0),
    discountCents: integer('discount_cents').notNull().default(0),
    closedAt: moment('closed_at'),
    expiresAt: moment('expires_at').notNull(),
  },
  (table) => [index('bills_expires_idx').on(table.expiresAt)],
);

const billId = () =>
  uuid('bill_id')
    .notNull()
    .references(() => bills.id, { onDelete: 'cascade' });

export const people = pgTable(
  'people',
  {
    id: uuid().primaryKey().defaultRandom(),
    billId: billId(),
    seat: integer().notNull(),
    name: text().notNull(),
    paysService: boolean('pays_service').notNull().default(true),
    tokenHash: text('token_hash'),
    pixKeyType: text('pix_key_type', { enum: pixKeyTypes }),
    pixKey: text('pix_key'),
  },
  (table) => [index('people_bill_idx').on(table.billId, table.seat)],
);

const personId = (name = 'person_id') =>
  uuid(name)
    .notNull()
    .references(() => people.id, { onDelete: 'cascade' });

export const items = pgTable(
  'items',
  {
    id: uuid().primaryKey().defaultRandom(),
    billId: billId(),
    line: integer().notNull(),
    version: integer().notNull().default(1),
    kind: text({ enum: itemKinds }).notNull(),
    name: text().notNull(),
    unitCents: integer('unit_cents').notNull(),
    quantity: integer().notNull(),
    split: text({ enum: splitModes }).notNull(),
  },
  (table) => [index('items_bill_idx').on(table.billId, table.line)],
);

export const shares = pgTable(
  'shares',
  {
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    personId: personId(),
    units: integer().notNull().default(1),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.personId] }), index('shares_person_idx').on(table.personId)],
);

export const payments = pgTable(
  'payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    billId: billId(),
    personId: personId(),
    amountCents: cents('amount_cents').notNull(),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (table) => [index('payments_bill_idx').on(table.billId, table.createdAt)],
);

export const transfers = pgTable(
  'transfers',
  {
    id: uuid().primaryKey().defaultRandom(),
    billId: billId(),
    position: integer().notNull(),
    fromId: personId('from_id'),
    toId: personId('to_id'),
    amountCents: cents('amount_cents').notNull(),
    paidAt: moment('paid_at'),
  },
  (table) => [index('transfers_bill_idx').on(table.billId, table.position)],
);
