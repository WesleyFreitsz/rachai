import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { BillStore } from '../core/bill-store';
import { errorMessage } from '../core/error-message';
import { type Bill, type PixCharge, pixKeyTypes } from '../core/models';
import { CentsPipe } from '../core/money';
import { CopyButton } from '../shared/copy-button';
import { Qr } from '../shared/qr';
import { Sheet } from '../shared/sheet';
import { PixKeyForm } from './pix-key-form';

@Component({
  selector: 'app-transfer-sheet',
  imports: [CentsPipe, CopyButton, PixKeyForm, Qr, Sheet],
  templateUrl: './transfer-sheet.html',
  styleUrl: './transfer-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferSheet {
  readonly bill = input.required<Bill>();
  readonly transferId = input.required<string>();
  readonly seatWanted = output();
  readonly closed = output();

  protected readonly store = inject(BillStore);
  protected readonly keyTypes = pixKeyTypes;

  protected readonly transfer = computed(() => {
    const transfer = this.bill().transfers.find(({ id }) => id === this.transferId());
    const personOf = (id?: string) => this.bill().people.find((person) => person.id === id);
    const [from, to] = [personOf(transfer?.fromId), personOf(transfer?.toId)];
    return transfer && from && to ? { ...transfer, from, to } : null;
  });
  protected readonly paying = computed(() => this.transfer()?.fromId === this.store.me()?.id);
  protected readonly receiving = computed(() => this.transfer()?.toId === this.store.me()?.id);
  private readonly pixPath = computed(() => {
    const transfer = this.transfer();
    return transfer?.to.hasPixKey && this.paying() ? `/transfers/${transfer.id}/pix` : null;
  });
  protected readonly charge = httpResource<PixCharge>(() => {
    const path = this.pixPath();
    return path ? { url: this.store.address(path), headers: this.store.headers() } : undefined;
  });
  protected readonly chargeFailure = computed(() => {
    const error = this.charge.error();
    return error ? errorMessage(error) : null;
  });
}
