import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Sse,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Observable } from 'rxjs';
import { BillStore, type BillView } from './bill-store.js';
import {
  type Fees,
  feesSchema,
  idSchema,
  type ItemEdit,
  itemEditSchema,
  type ItemInput,
  itemSchema,
  type NewPerson,
  newPersonSchema,
  type OpenBill,
  openBillSchema,
  paidSchema,
  type PaymentInput,
  paymentSchema,
  type PersonChanges,
  personChangesSchema,
  type PixKey,
  pixKeySchema,
  versionSchema,
} from './bills.schemas.js';
import { BillsService, type OpenedBill } from './bills.service.js';
import { ItemsService } from './items.service.js';
import { PaymentsService, type PixCharge } from './payments.service.js';
import { PeopleService } from './people.service.js';

const SEAT = 'x-seat';
const OPENING_LIMIT = { default: { limit: 20, ttl: 60 * 60 * 1000 } };

@Controller('bills')
export class BillsController {
  constructor(
    private readonly bills: BillsService,
    private readonly store: BillStore,
    private readonly people: PeopleService,
    private readonly items: ItemsService,
    private readonly payments: PaymentsService,
  ) {}

  @Post()
  @Throttle(OPENING_LIMIT)
  open(@Body({ schema: openBillSchema }) input: OpenBill): Promise<OpenedBill> {
    return this.bills.open(input);
  }

  @Post('example')
  @Throttle(OPENING_LIMIT)
  openExample(): Promise<OpenedBill> {
    return this.bills.openExample();
  }

  @Get(':secret')
  read(@Param('secret') secret: string): Promise<BillView> {
    return this.store.view(secret);
  }

  @Sse(':secret/events')
  watch(@Param('secret') secret: string): Promise<Observable<{ type?: string; data: BillView | string }>> {
    return this.store.watch(secret);
  }

  @Patch(':secret/fees')
  changeFees(
    @Param('secret') secret: string,
    @Body({ schema: feesSchema }) fees: Fees,
  ): Promise<BillView> {
    return this.bills.changeFees(secret, fees);
  }

  @Put(':secret/closing')
  close(@Param('secret') secret: string): Promise<BillView> {
    return this.bills.close(secret);
  }

  @Delete(':secret/closing')
  reopen(@Param('secret') secret: string): Promise<BillView> {
    return this.bills.reopen(secret);
  }

  @Post(':secret/people')
  addPerson(
    @Param('secret') secret: string,
    @Body({ schema: newPersonSchema }) { name }: NewPerson,
  ): Promise<BillView> {
    return this.people.add(secret, name);
  }

  @Patch(':secret/people/:id')
  updatePerson(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: personChangesSchema }) changes: PersonChanges,
  ): Promise<BillView> {
    return this.people.update(secret, id, changes);
  }

  @Delete(':secret/people/:id')
  removePerson(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<BillView> {
    return this.people.remove(secret, id);
  }

  @Post(':secret/people/:id/seat')
  takeSeat(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<{ token: string }> {
    return this.people.takeSeat(secret, id);
  }

  @Delete(':secret/people/:id/seat')
  releaseSeat(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Headers(SEAT) token: string | undefined,
  ): Promise<BillView> {
    return this.people.releaseSeat(secret, id, token);
  }

  @Put(':secret/people/:id/pix-key')
  savePixKey(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Headers(SEAT) token: string | undefined,
    @Body({ schema: pixKeySchema }) pix: PixKey,
  ): Promise<BillView> {
    return this.people.savePixKey(secret, id, token, pix);
  }

  @Delete(':secret/people/:id/pix-key')
  removePixKey(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Headers(SEAT) token: string | undefined,
  ): Promise<BillView> {
    return this.people.savePixKey(secret, id, token, null);
  }

  @Post(':secret/items')
  addItem(
    @Param('secret') secret: string,
    @Body({ schema: itemSchema }) item: ItemInput,
  ): Promise<BillView> {
    return this.items.add(secret, item);
  }

  @Put(':secret/items/:id')
  editItem(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: itemEditSchema }) edit: ItemEdit,
  ): Promise<BillView> {
    return this.items.edit(secret, id, edit);
  }

  @Delete(':secret/items/:id')
  removeItem(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Query('version', { schema: versionSchema }) version: number,
  ): Promise<BillView> {
    return this.items.remove(secret, id, version);
  }

  @Post(':secret/items/:id/shares/:personId')
  assignItem(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Param('personId', { schema: idSchema }) personId: string,
  ): Promise<BillView> {
    return this.items.assign(secret, id, personId);
  }

  @Post(':secret/payments')
  addPayment(
    @Param('secret') secret: string,
    @Body({ schema: paymentSchema }) payment: PaymentInput,
  ): Promise<BillView> {
    return this.payments.add(secret, payment);
  }

  @Delete(':secret/payments/:id')
  removePayment(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<BillView> {
    return this.payments.remove(secret, id);
  }

  @Get(':secret/transfers/:id/pix')
  chargePix(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Headers(SEAT) token: string | undefined,
  ): Promise<PixCharge> {
    return this.payments.charge(secret, id, token);
  }

  @Put(':secret/transfers/:id/paid')
  markPaid(
    @Param('secret') secret: string,
    @Param('id', { schema: idSchema }) id: string,
    @Headers(SEAT) token: string | undefined,
    @Body({ schema: paidSchema }) { paid }: { paid: boolean },
  ): Promise<BillView> {
    return this.payments.markPaid(secret, id, token, paid);
  }
}
