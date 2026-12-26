import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq } from 'drizzle-orm';
import { type Database, InjectDatabase } from '../db/database.js';
import { payments, people, transfers } from '../db/schema.js';
import { BillStore, type BillView } from './bill-store.js';
import { MAX_PAYMENTS, type PaymentInput } from './bills.schemas.js';
import { PeopleService } from './people.service.js';
import { type PixKeyType, pixPayload } from './pix.js';

export interface PixCharge {
  payload: string;
  key: string;
  keyType: PixKeyType;
}

const missingTransfer = () => new NotFoundException('Esta transferência não existe mais.');

@Injectable()
export class PaymentsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly store: BillStore,
    private readonly people: PeopleService,
  ) {}

  add(secret: string, payment: PaymentInput): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const [current] = await tx
        .select({ total: count() })
        .from(payments)
        .where(eq(payments.billId, bill.id));
      if ((current?.total ?? 0) >= MAX_PAYMENTS) {
        throw new ConflictException(`Cabem até ${MAX_PAYMENTS} pagamentos.`);
      }
      await this.people.assertInBill(tx, bill.id, [payment.personId]);
      await tx.insert(payments).values({ ...payment, billId: bill.id });
    });
  }

  remove(secret: string, id: string): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const removed = await tx
        .delete(payments)
        .where(and(eq(payments.id, id), eq(payments.billId, bill.id)))
        .returning({ id: payments.id });
      if (removed.length === 0) throw new NotFoundException('Este pagamento já foi apagado.');
    });
  }

  async charge(secret: string, id: string, token: string | undefined): Promise<PixCharge> {
    const bill = await this.store.find(secret);
    const requester = await this.people.seatOf(this.db, bill.id, token);
    const [transfer] = await this.db
      .select({
        fromId: transfers.fromId,
        cents: transfers.amountCents,
        receiver: people.name,
        key: people.pixKey,
        keyType: people.pixKeyType,
      })
      .from(transfers)
      .innerJoin(people, eq(people.id, transfers.toId))
      .where(and(eq(transfers.id, id), eq(transfers.billId, bill.id)));
    if (!transfer) throw missingTransfer();
    if (transfer.fromId !== requester.id) throw new ForbiddenException('Só quem vai pagar vê a chave Pix.');
    const { key, keyType, receiver, cents } = transfer;
    if (!key || !keyType) throw new ConflictException(`${receiver} ainda não informou a chave Pix.`);
    return { payload: pixPayload({ key, receiver, cents }), key, keyType };
  }

  markPaid(secret: string, id: string, token: string | undefined, paid: boolean): Promise<BillView> {
    return this.store.change(secret, 'closed', async (tx, bill) => {
      const requester = await this.people.seatOf(tx, bill.id, token);
      const [transfer] = await tx
        .select({ fromId: transfers.fromId, toId: transfers.toId })
        .from(transfers)
        .where(and(eq(transfers.id, id), eq(transfers.billId, bill.id)));
      if (!transfer) throw missingTransfer();
      if (![transfer.fromId, transfer.toId].includes(requester.id)) {
        throw new ForbiddenException('Só quem paga ou quem recebe marca esta transferência.');
      }
      await tx
        .update(transfers)
        .set({ paidAt: paid ? new Date() : null })
        .where(eq(transfers.id, id));
    });
  }
}
