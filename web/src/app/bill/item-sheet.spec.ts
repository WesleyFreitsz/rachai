import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { BillStore } from '../core/bill-store';
import type { ItemInput } from '../core/models';
import { bill, item } from '../testing/bills';
import { ItemSheet } from './item-sheet';

describe('ItemSheet', () => {
  const store = {
    busy: signal(false),
    failure: signal<string | null>(null),
    editItem: vi.fn<(id: string, version: number, input: ItemInput, done: () => void) => void>(),
    addItem: vi.fn<(input: ItemInput, done: () => void) => void>(),
  };
  let fixture: ComponentFixture<ItemSheet>;

  const page = () => fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...page().querySelectorAll('button')].find((candidate) => candidate.textContent.includes(text));
  const type = (index: number, value: string) => {
    const field = page().querySelectorAll<HTMLInputElement>('.field > input')[index];
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  const submit = async () => {
    page()
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = () => undefined;
    TestBed.configureTestingModule({ providers: [{ provide: BillStore, useValue: store }] });
    fixture = TestBed.createComponent(ItemSheet);
    fixture.componentRef.setInput('bill', bill({ items: [item()] }));
  });

  it('avisa quando outra pessoa muda o item no meio da edição e só salva depois da escolha', async () => {
    fixture.componentRef.setInput('item', item());
    await fixture.whenStable();
    type(0, 'Fritas com queijo');
    fixture.componentRef.setInput('item', item({ version: 2, quantity: 2 }));
    await fixture.whenStable();
    expect(page().querySelector('.rival')?.textContent).toContain('2 × Fritas');
    expect(button('Salvar item')?.disabled).toBe(true);

    button('Manter a minha')?.click();
    await fixture.whenStable();
    await submit();
    const [id, version, input] = store.editItem.mock.lastCall ?? [];
    expect([id, version]).toEqual(['fritas', 2]);
    expect(input).toMatchObject({ name: 'Fritas com queijo', quantity: 1 });
  });

  it('não deixa salvar item que outra pessoa já tirou', async () => {
    fixture.componentRef.setInput('item', item());
    fixture.componentRef.setInput('gone', true);
    await fixture.whenStable();
    expect(page().querySelector('[role=alert]')?.textContent).toContain('tirou este item');
    expect(button('Salvar item')?.disabled).toBe(true);
  });

  it('lança por unidade só com o teclado e recusa preço que não entende', async () => {
    await fixture.whenStable();
    type(1, 'caro');
    await submit();
    expect(page().textContent).toContain('Escreva o preço como 14,90.');

    type(0, 'Cerveja');
    type(1, '14,90');
    const more = page().querySelector<HTMLButtonElement>('[aria-label="Mais um"]');
    for (let click = 0; click < 3; click++) more?.click();
    await fixture.whenStable();
    page().querySelectorAll<HTMLInputElement>('[name=split]')[1].dispatchEvent(new Event('change'));
    await fixture.whenStable();
    page().querySelector<HTMLButtonElement>('[aria-label="Pôr uma unidade para Ana"]')?.click();
    await fixture.whenStable();
    expect(page().textContent).toContain('Falta dizer de quem é 1 unidade.');
    await submit();
    expect(store.addItem.mock.lastCall?.[0]).toEqual({
      kind: 'garrafa',
      name: 'Cerveja',
      unitCents: 1490,
      quantity: 4,
      split: 'units',
      shares: [
        { personId: 'Ana', units: 2 },
        { personId: 'Beto', units: 1 },
      ],
    });
  });
});
