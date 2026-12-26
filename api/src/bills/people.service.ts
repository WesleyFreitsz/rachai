import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { createSecret, hashSecret } from '../common/secret.js';
import type { Database } from '../db/database.js';
import { payments, people, shares } from '../db/schema.js';
import { BillStore, type BillView } from './bill-store.js';
import { MAX_PEOPLE, type PersonChanges, type PixKey } from './bills.schemas.js';

type Person = typeof people.$inferSelect;

const missingPerson = () => new NotFoundException('Esta pessoa já saiu da mesa.');

@Injectable()
export class PeopleService {
  constructor(private readonly store: BillStore) {}

  add(secret: string, name: string): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const seated = await this.list(tx, bill.id);
      if (seated.length >= MAX_PEOPLE) throw new ConflictException(`A mesa já tem ${MAX_PEOPLE} pessoas.`);
      this.assertNewName(seated, name);
      await tx.insert(people).values({ billId: bill.id, name, seat: (seated.at(-1)?.seat ?? -1) + 1 });
    });
  }

  update(secret: string, id: string, changes: PersonChanges): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const seated = await this.list(tx, bill.id);
      if (!seated.some((person) => person.id === id)) throw missingPerson();
      if (changes.name) {
        this.assertNewName(
          seated.filter((person) => person.id !== id),
          changes.name,
        );
      }
      await tx.update(people).set(changes).where(eq(people.id, id));
    });
  }

  remove(secret: string, id: string): Promise<BillView> {
    return this.store.change(secret, 'open', async (tx, bill) => {
      const [share] = await tx.select().from(shares).where(eq(shares.personId, id)).limit(1);
      const [payment] = await tx.select().from(payments).where(eq(payments.personId, id)).limit(1);
      if (share || payment) {
        throw new ConflictException('Esta pessoa ainda tem consumo ou pagamento lançado. Tire isso antes.');
      }
      const removed = await tx
        .delete(people)
        .where(and(eq(people.id, id), eq(people.billId, bill.id)))
        .returning({ id: people.id });
      if (removed.length === 0) throw missingPerson();
    });
  }

  async takeSeat(secret: string, id: string): Promise<{ token: string }> {
    const token = createSecret();
    await this.store.change(secret, 'any', async (tx, bill) => {
      const [seated] = await tx
        .update(people)
        .set({ tokenHash: hashSecret(token) })
        .where(and(eq(people.id, id), eq(people.billId, bill.id), isNull(people.tokenHash)))
        .returning({ id: people.id });
      if (seated) return;
      if ((await this.list(tx, bill.id)).some((person) => person.id === id)) {
        throw new ConflictException('Este lugar já está em outro aparelho.');
      }
      throw missingPerson();
    });
    return { token };
  }

  releaseSeat(secret: string, id: string, token: string | undefined): Promise<BillView> {
    return this.store.change(secret, 'any', async (tx, bill) => {
      const requester = await this.seatOf(tx, bill.id, token);
      if (requester.id !== id && requester.seat !== 0) {
        throw new ForbiddenException('Só quem abriu a mesa libera o lugar de outra pessoa.');
      }
      await tx
        .update(people)
        .set({ tokenHash: null })
        .where(and(eq(people.id, id), eq(people.billId, bill.id)));
    });
  }

  savePixKey(secret: string, id: string, token: string | undefined, pix: PixKey | null): Promise<BillView> {
    return this.store.change(secret, 'any', async (tx, bill) => {
      const requester = await this.seatOf(tx, bill.id, token);
      if (requester.id !== id) throw new ForbiddenException('Cada um informa só a própria chave.');
      await tx
        .update(people)
        .set({ pixKey: pix?.key ?? null, pixKeyType: pix?.type ?? null })
        .where(eq(people.id, id));
    });
  }

  async seatOf(db: Database, billId: string, token: string | undefined): Promise<Person> {
    const [person] = token
      ? await db
          .select()
          .from(people)
          .where(and(eq(people.billId, billId), eq(people.tokenHash, hashSecret(token))))
      : [];
    if (!person) throw new ForbiddenException('Escolha quem é você na mesa para continuar.');
    return person;
  }

  async assertInBill(db: Database, billId: string, ids: string[]): Promise<void> {
    const known = new Set((await this.list(db, billId)).map(({ id }) => id));
    if (!ids.every((id) => known.has(id))) {
      throw new BadRequestException('Alguém desta divisão já saiu da mesa.');
    }
  }

  private list(db: Database, billId: string): Promise<Person[]> {
    return db.select().from(people).where(eq(people.billId, billId)).orderBy(asc(people.seat));
  }

  private assertNewName(seated: Person[], name: string): void {
    const taken = seated.some(
      (person) => person.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'),
    );
    if (taken) throw new ConflictException('Já tem alguém com este nome na mesa.');
  }
}
