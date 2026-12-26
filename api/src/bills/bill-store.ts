import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, gt, lte, sql } from 'drizzle-orm';
import { defer, filter, interval, map, merge, type Observable, Subject } from 'rxjs';
import { hashSecret } from '../common/secret.js';
import { type Database, InjectDatabase } from '../db/database.js';
import { bills, items, payments, people, shares, transfers } from '../db/schema.js';
import type { ItemKind } from './bills.schemas.js';
import { type ItemSummary, type PersonSummary, type SplitMode, summarize, type Totals } from './summary.js';

const HEARTBEAT_MS = 25_000;

export type BillRow = typeof bills.$inferSelect;

export interface PersonView extends PersonSummary {
  name: string;
  seat: number;
  paysService: boolean;
  seated: boolean;
  hasPixKey: boolean;
}

export interface ItemView extends ItemSummary {
  version: number;
  kind: ItemKind;
  name: string;
  unitCents: number;
  quantity: number;
  split: SplitMode;
}

export interface PaymentView {
  id: string;
  personId: string;
  amountCents: number;
}

export interface TransferView {
  id: string;
  fromId: string;
  toId: string;
  amountCents: number;
  paid: boolean;
}

export interface BillView {
  name: string;
  example: boolean;
  revision: number;
  closed: boolean;
  expiresAt: Date;
  servicePercent: number;
  coverCents: number;
  discountCents: number;
  people: PersonView[];
  items: ItemView[];
  payments: PaymentView[];
  transfers: TransferView[];
  totals: Totals;
}

const missingBill = () => new NotFoundException('Esta mesa não existe ou já foi apagada.');

const matches = (secret: string) =>
  and(eq(bills.secretHash, hashSecret(secret)), gt(bills.expiresAt, new Date()));

@Injectable()
export class BillStore {
  private readonly changes = new Subject<{ billId: string; view: BillView }>();

  constructor(@InjectDatabase() private readonly db: Database) {}

  async find(secret: string): Promise<BillRow> {
    const [bill] = await this.db.select().from(bills).where(matches(secret));
    if (!bill) throw missingBill();
    return bill;
  }

  async view(secret: string): Promise<BillView> {
    return this.read(this.db, await this.find(secret));
  }

  async watch(secret: string): Promise<Observable<{ type?: string; data: BillView | string }>> {
    const { id } = await this.find(secret);
    return merge(
      this.changes.pipe(
        filter(({ billId }) => billId === id),
        map(({ view }) => ({ data: view })),
      ),
      defer(() => this.view(secret)).pipe(map((view) => ({ data: view }))),
      interval(HEARTBEAT_MS).pipe(map(() => ({ type: 'ping', data: 'ping' }))),
    );
  }

  async change(
    secret: string,
    phase: 'open' | 'closed' | 'any',
    work: (tx: Database, bill: BillRow) => Promise<void>,
  ): Promise<BillView> {
    const change = await this.db.transaction(async (tx) => {
      const [bill] = await tx
        .update(bills)
        .set({ revision: sql`${bills.revision} + 1` })
        .where(matches(secret))
        .returning();
      if (!bill) throw missingBill();
      if (phase === 'open' && bill.closedAt) {
        throw new ConflictException('A conta está fechada. Reabra para mudar.');
      }
      if (phase === 'closed' && !bill.closedAt) throw new ConflictException('A conta ainda está aberta.');
      await work(tx, bill);
      return { billId: bill.id, view: await this.read(tx, bill) };
    });
    this.changes.next(change);
    return change.view;
  }

  async deleteExpired(): Promise<void> {
    await this.db.delete(bills).where(lte(bills.expiresAt, new Date()));
  }

  async read(db: Database, { id }: Pick<BillRow, 'id'>): Promise<BillView> {
    const [bill] = await db.select().from(bills).where(eq(bills.id, id));
    if (!bill) throw missingBill();
    const peopleRows = await db.select().from(people).where(eq(people.billId, id)).orderBy(asc(people.seat));
    const itemRows = await db.select().from(items).where(eq(items.billId, id)).orderBy(asc(items.line));
    const shareRows = await db
      .select({ itemId: shares.itemId, personId: shares.personId, units: shares.units })
      .from(shares)
      .innerJoin(people, eq(people.id, shares.personId))
      .where(eq(people.billId, id))
      .orderBy(asc(people.seat));
    const paymentRows = await db
      .select({ id: payments.id, personId: payments.personId, amountCents: payments.amountCents })
      .from(payments)
      .where(eq(payments.billId, id))
      .orderBy(asc(payments.createdAt), asc(payments.id));
    const transferRows = await db
      .select()
      .from(transfers)
      .where(eq(transfers.billId, id))
      .orderBy(asc(transfers.position));

    const { name, example, revision, expiresAt, servicePercent, coverCents, discountCents } = bill;
    const summary = summarize({
      servicePercent,
      coverCents,
      discountCents,
      people: peopleRows,
      items: itemRows.map((item) => ({
        ...item,
        shares: shareRows.filter(({ itemId }) => itemId === item.id),
      })),
      payments: paymentRows,
    });
    return {
      name,
      example,
      revision,
      closed: bill.closedAt !== null,
      expiresAt,
      servicePercent,
      coverCents,
      discountCents,
      people: summary.people.map((person, index) => {
        const { name, seat, paysService, tokenHash, pixKey } = peopleRows[index]!;
        return { ...person, name, seat, paysService, seated: tokenHash !== null, hasPixKey: pixKey !== null };
      }),
      items: summary.items.map((item, index) => {
        const { version, kind, name, unitCents, quantity, split } = itemRows[index]!;
        return { ...item, version, kind, name, unitCents, quantity, split };
      }),
      payments: paymentRows,
      transfers: transferRows.map(({ id, fromId, toId, amountCents, paidAt }) => ({
        id,
        fromId,
        toId,
        amountCents,
        paid: paidAt !== null,
      })),
      totals: summary.totals,
    };
  }
}
