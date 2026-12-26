import { Module } from '@nestjs/common';
import { BillStore } from './bill-store.js';
import { BillsController } from './bills.controller.js';
import { BillsService } from './bills.service.js';
import { ItemsService } from './items.service.js';
import { PaymentsService } from './payments.service.js';
import { PeopleService } from './people.service.js';

@Module({
  controllers: [BillsController],
  providers: [BillStore, BillsService, PeopleService, ItemsService, PaymentsService],
})
export class BillsModule {}
