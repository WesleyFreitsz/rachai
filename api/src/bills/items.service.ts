import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, max, sql, sum } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { items, shares } from '../db/schema.js';
import { BillStore, type BillView } from './bill-store.js';
import { type ItemEdit, type ItemInput, MAX_ITEMS } from './bills.schemas.js';
import { PeopleService } from './people.service.js';

@Injectable()
export class ItemsService {
  constructor(
    private readonly store: BillStore,
    private readonly people: PeopleService,
  ) {}

  add(secret: string, { shares: portions, ...item }: ItemInput): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const [current] = await tx
        .select({ total: count(), line: max(items.line) })
        .from(items)
        .where(eq(items.billId, bill.id));
      if ((current?.total ?? 0) >= MAX_ITEMS) {
        throw new ConflictException(`A comanda vai até ${MAX_ITEMS} itens.`);
      }
      const [row] = await tx
        .insert(items)
        .values({ ...item, billId: bill.id, line: (current?.line ?? -1) + 1 })
        .returning({ id: items.id });
      await this.writeShares(tx, bill.id, row!.id, portions);
    });
  }

  edit(secret: string, id: string, { version, item }: ItemEdit): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const { shares: portions, ...changes } = item;
      const edited = await tx
        .update(items)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(items.id, id), eq(items.billId, bill.id), eq(items.version, version)))
        .returning({ id: items.id });
      if (edited.length === 0) await this.explainMiss(tx, bill.id, id);
      await tx.delete(shares).where(eq(shares.itemId, id));
      await this.writeShares(tx, bill.id, id, portions);
    });
  }

  remove(secret: string, id: string, version: number): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const removed = await tx
        .delete(items)
        .where(and(eq(items.id, id), eq(items.billId, bill.id), eq(items.version, version)))
        .returning({ id: items.id });
      if (removed.length === 0) await this.explainMiss(tx, bill.id, id);
    });
  }

  assign(secret: string, id: string, personId: string): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const [item] = await tx
        .update(items)
        .set({ version: sql`${items.version} + 1` })
        .where(and(eq(items.id, id), eq(items.billId, bill.id)))
        .returning();
      if (!item) throw this.missingItem();
      await this.people.assertInBill(tx, bill.id, [personId]);
      if (item.split === 'units') {
        const [taken] = await tx
          .select({ units: sum(shares.units).mapWith(Number) })
          .from(shares)
          .where(eq(shares.itemId, id));
        if ((taken?.units ?? 0) >= item.quantity) {
          throw new ConflictException('Todas as unidades deste item já têm dono.');
        }
      }
      const units = item.split === 'units' ? sql`${shares.units} + 1` : 1;
      await tx
        .insert(shares)
        .values({ itemId: id, personId })
        .onConflictDoUpdate({ target: [shares.itemId, shares.personId], set: { units } });
    });
  }

  private async writeShares(
    tx: Database,
    billId: string,
    itemId: string,
    portions: ItemInput['shares'],
  ): Promise<void> {
    if (portions.length === 0) return;
    await this.people.assertInBill(
      tx,
      billId,
      portions.map(({ personId }) => personId),
    );
    await tx.insert(shares).values(portions.map((portion) => ({ ...portion, itemId })));
  }

  private missingItem(): NotFoundException {
    return new NotFoundException('Este item já saiu da comanda.');
  }

  private async explainMiss(tx: Database, billId: string, id: string): Promise<never> {
    const [item] = await tx
      .select({ id: items.id })
      .from(items)
      .where(and(eq(items.id, id), eq(items.billId, billId)));
    if (!item) throw this.missingItem();
    throw new ConflictException('Alguém mexeu neste item enquanto você editava. Confira e salve de novo.');
  }
}
