import {
  ConflictException,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { createSecret, hashSecret } from '../common/secret.js';
import { type Database, InjectDatabase } from '../db/database.js';
import { bills, items, payments, people, shares, transfers } from '../db/schema.js';
import { BillStore, type BillView } from './bill-store.js';
import type { Fees, OpenBill } from './bills.schemas.js';
import { exampleBill } from './example-bill.js';
import { settle } from './settle.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_DAYS = 30;
const EXAMPLE_LIFETIME_DAYS = 1;
const CLEANUP_MS = 60 * 60 * 1000;

export interface OpenedBill {
  secret: string;
  personId: string;
  token: string;
}

@Injectable()
export class BillsService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(BillsService.name);
  private cleanup?: NodeJS.Timeout;

  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly store: BillStore,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.store.deleteExpired();
    this.cleanup = setInterval(() => {
      this.store.deleteExpired().catch(() => this.logger.error('Não deu para apagar as mesas vencidas'));
    }, CLEANUP_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.cleanup);
  }

  open(input: OpenBill): Promise<OpenedBill> {
    return this.create(
      { name: input.name },
      input.people.map((name) => ({ name })),
      async () => undefined,
    );
  }

  openExample(): Promise<OpenedBill> {
    const { name, coverCents } = exampleBill;
    const guests = exampleBill.people.map(({ pixKey, ...person }) => ({
      ...person,
      ...(pixKey && { pixKey, pixKeyType: 'email' as const }),
    }));
    return this.create({ name, coverCents, example: true }, guests, async (tx, billId, seats) => {
      const rows = await tx
        .insert(items)
        .values(exampleBill.items.map(({ shares: portions, ...item }, line) => ({ ...item, billId, line })))
        .returning({ id: items.id });
      await tx.insert(shares).values(
        exampleBill.items.flatMap((item, line) =>
          item.shares.map(([seat, units]) => ({ itemId: rows[line]!.id, personId: seats[seat]!, units })),
        ),
      );
      await tx.insert(payments).values(
        exampleBill.payments.map(({ seat, amountCents }) => ({
          billId,
          personId: seats[seat]!,
          amountCents,
        })),
      );
    });
  }

  changeFees(secret: string, fees: Fees): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      await tx.update(bills).set(fees).where(eq(bills.id, bill.id));
    });
  }

  close(secret: string): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const { items: lines, people: seats, totals } = await this.store.read(tx, bill);
      if (lines.length === 0) throw new ConflictException('Lance ao menos um item antes de fechar.');
      if (totals.unassignedCents > 0) throw new ConflictException('Ainda tem item sem dono na mesa.');
      if (totals.paidCents !== totals.totalCents) {
        throw new ConflictException('O que foi pago ao bar ainda não bate com o total da conta.');
      }
      const plan = settle(seats.map(({ id, balanceCents }) => ({ personId: id, cents: balanceCents })));
      if (plan.length > 0) {
        await tx.insert(transfers).values(
          plan.map(({ fromId, toId, cents }, position) => ({
            billId: bill.id,
            position,
            fromId,
            toId,
            amountCents: cents,
          })),
        );
      }
      await tx.update(bills).set({ closedAt: new Date() }).where(eq(bills.id, bill.id));
    });
  }

  reopen(secret: string): Promise<BillView> {
    return this.store.change(secret, 'closed', async (tx, bill) => {
      const removed = await tx
        .delete(transfers)
        .where(eq(transfers.billId, bill.id))
        .returning({ paidAt: transfers.paidAt });
      if (removed.some(({ paidAt }) => paidAt)) {
        throw new ConflictException('Já tem Pix marcado como pago. Desmarque antes de reabrir a conta.');
      }
      await tx.update(bills).set({ closedAt: null }).where(eq(bills.id, bill.id));
    });
  }

  private create(
    bill: { name: string; coverCents?: number; example?: boolean },
    guests: Omit<typeof people.$inferInsert, 'billId' | 'seat'>[],
    fill: (tx: Database, billId: string, seats: string[]) => Promise<void>,
  ): Promise<OpenedBill> {
    const [secret, token] = [createSecret(), createSecret()];
    const days = bill.example ? EXAMPLE_LIFETIME_DAYS : LIFETIME_DAYS;
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(bills)
        .values({ ...bill, secretHash: hashSecret(secret), expiresAt: new Date(Date.now() + days * DAY_MS) })
        .returning({ id: bills.id });
      const billId = row!.id;
      const seats = await tx
        .insert(people)
        .values(
          guests.map((guest, seat) => ({
            ...guest,
            billId,
            seat,
            tokenHash: seat === 0 ? hashSecret(token) : null,
          })),
        )
        .returning({ id: people.id });
      const ids = seats.map(({ id }) => id);
      await fill(tx, billId, ids);
      return { secret, token, personId: ids[0]! };
    });
  }
}
