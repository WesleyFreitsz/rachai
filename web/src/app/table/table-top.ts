import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { ItemKind } from '../core/models';
import { coasterUrl } from './coaster-art';
import {
  COASTER_RADIUS,
  frameTable,
  labelRooms,
  nearestSeat,
  PITCH,
  type Placed,
  project,
  seatSpots,
  type Spot,
  thingSpots,
  tie,
  unproject,
  type View,
} from './layout';
import type { TableScene } from './scene';

export interface TablePerson {
  id: string;
  design: number;
  name: string;
  detail: string;
}

export interface TableThing {
  id: string;
  kind: ItemKind;
  name: string;
  loose: boolean;
  people: string[];
}

export interface TableNote {
  id: string;
  label: string;
  detail: string;
  paid: boolean;
  fromId: string;
  toId: string;
}

interface Drag {
  id: string;
  spot: Spot;
  personId: string | null;
}

const DRAG_THRESHOLD = 6;
const NAME_LABEL_HEIGHT = 26;
const FULL_LABEL_HEIGHT = 46;
const DETAIL_LABEL_WIDTH = 132;
const DETAIL_COASTER_SIZE = 74;
const SQUASH = Math.sin(PITCH);

const shapes: Record<ItemKind, { width: number; height: number; middle: number; picture: number }> = {
  garrafa: { width: 0.72, height: 1.76, middle: 1, picture: 2.16 },
  copo: { width: 0.72, height: 1.12, middle: 0.48, picture: 1.29 },
  fritas: { width: 1.64, height: 1.6, middle: 0.2, picture: 1.81 },
  espetinho: { width: 1.7, height: 0.9, middle: 0.15, picture: 2.04 },
  refrigerante: { width: 0.62, height: 1.02, middle: 0.5, picture: 1.22 },
  caipirinha: { width: 0.86, height: 1.2, middle: 0.5, picture: 1.56 },
  papelzinho: { width: 0.84, height: 0.76, middle: 0.12, picture: 0.88 },
};

@Component({
  selector: 'app-table-top',
  templateUrl: './table-top.html',
  styleUrl: './table-top.css',
  host: { '[class.ready]': '!!scene()', '[class.dragging]': '!!drag()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TableTop {
  readonly people = input.required<TablePerson[]>();
  readonly things = input<TableThing[]>([]);
  readonly notes = input<TableNote[]>([]);
  readonly interactive = input(true);
  readonly personPicked = output<string>();
  readonly thingPicked = output<string>();
  readonly notePicked = output<string>();
  readonly dropped = output<{ thing: TableThing; person: TablePerson }>();

  protected readonly scene = signal<TableScene | undefined>(undefined);
  protected readonly drag = signal<Drag | null>(null);
  protected readonly squash = SQUASH;
  private readonly view = signal<View | null>(null);
  private readonly pointed = signal<string | null>(null);

  private readonly seats = computed(() => {
    const view = this.view();
    return view ? seatSpots(view, this.people().length) : [];
  });

  protected readonly coasters = computed(() => {
    const view = this.view();
    if (!view) return [];
    const seats = this.seats().map((spot) => {
      const { x, y, unit } = project(view, spot);
      return { spot, x, y, size: COASTER_RADIUS * 2 * spot.scale * unit };
    });
    const rooms = labelRooms(view, seats, FULL_LABEL_HEIGHT);
    const detailed = seats.every(
      ({ size }, seat) => size >= DETAIL_COASTER_SIZE && rooms[seat] >= DETAIL_LABEL_WIDTH,
    );
    const widths = detailed ? rooms : labelRooms(view, seats, NAME_LABEL_HEIGHT);
    return this.people().map((person, seat) => ({
      ...person,
      ...seats[seat],
      detailed,
      labelWidth: widths[seat],
      art: coasterUrl(person.design),
    }));
  });

  private readonly placedThings = computed(() => {
    const view = this.view();
    if (!view) return [];
    const byHeight = [...this.things()].sort((a, b) => shapes[b.kind].height - shapes[a.kind].height);
    const spots = thingSpots(view, byHeight.length);
    return byHeight.map((thing, index) => ({ ...thing, spot: spots[index] }));
  });

  protected readonly pieces = computed(() => {
    const [view, drag] = [this.view(), this.drag()];
    if (!view) return [];
    return this.placedThings().map((thing) => {
      const shape = shapes[thing.kind];
      const held = drag?.id === thing.id;
      const { x, y, unit } = project(view, held ? drag.spot : thing.spot, shape.middle * thing.spot.scale);
      const size = unit * thing.spot.scale;
      return {
        ...thing,
        held,
        x,
        y,
        width: Math.max(44, shape.width * size),
        height: Math.max(44, shape.height * size),
        picture: shape.picture * size,
        source: `/itens/${thing.kind}.webp`,
      };
    });
  });

  protected readonly slips = computed(() => {
    const view = this.view();
    if (!view) return [];
    const spots = thingSpots(view, this.notes().length);
    return this.notes().map((note, index) => {
      const spot = { ...spots[index], turn: spots[index].turn * 0.4 };
      const { x, y, unit } = project(view, spot, 0.12);
      return { ...note, spot, x, y, width: Math.max(64, 1.25 * unit * spot.scale) };
    });
  });

  private readonly ties = computed(() => {
    const seatOf = new Map(this.coasters().map(({ id, spot }) => [id, spot]));
    const link = (id: string, from: Placed, personId: string, reach: number) => {
      const seat = seatOf.get(personId);
      return seat ? [{ id: `${id}:${personId}`, ...tie(from, seat, reach) }] : [];
    };
    const [drag, pointed] = [this.drag(), this.pointed()];
    const things = this.placedThings().map((thing) =>
      thing.id === drag?.id ? { ...thing, spot: { ...thing.spot, ...drag.spot } } : thing,
    );
    const shown =
      pointed && this.people().some(({ id }) => id === pointed)
        ? things.flatMap((thing) => (thing.people.includes(pointed) ? [{ ...thing, people: [pointed] }] : []))
        : [things.find(({ id }) => id === pointed) ?? things.findLast(({ people }) => people.length > 0)];
    return [
      ...shown.flatMap((thing) =>
        thing
          ? thing.people.flatMap((personId) =>
              link(thing.id, thing.spot, personId, shapes[thing.kind].width * 0.48),
            )
          : [],
      ),
      ...this.slips().flatMap(({ id, spot, fromId, toId }) => [
        ...link(id, spot, fromId, 0.55),
        ...link(id, spot, toId, 0.55),
      ]),
    ];
  });

  protected readonly strings = computed(() => {
    const view = this.view();
    if (!view) return [];
    return this.ties().map(({ id, from, to }) => {
      const [start, end] = [project(view, from), project(view, to)];
      return { id, x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    });
  });

  private readonly arrangement = computed(() => {
    const seatOf = new Map(this.coasters().map(({ id, spot }) => [id, spot]));
    return {
      coasters: this.coasters().map(({ id, design, spot }) => ({ ...spot, id, design })),
      things: this.placedThings().map(({ id, kind, spot }) => ({ ...spot, id, kind })),
      notes: this.slips().flatMap(({ id, spot, fromId, toId }) => {
        const [from, to] = [seatOf.get(fromId), seatOf.get(toId)];
        return from && to ? [{ ...spot, id, ...tie(from, to, COASTER_RADIUS) }] : [];
      }),
      threads: this.ties(),
    };
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly closed = new AbortController();
  private grabbed: { id: string; x: number; y: number } | null = null;
  private justDropped = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.closed.abort());
    effect(() => {
      const [scene, view] = [this.scene(), this.view()];
      if (scene && view) scene.frame(view);
    });
    effect(() => this.scene()?.arrange(this.arrangement()));
    afterNextRender(() => {
      const resizing = new ResizeObserver(() => this.measure());
      resizing.observe(this.host);
      this.closed.signal.addEventListener('abort', () => resizing.disconnect());
      this.measure();
      const context = this.canvas().nativeElement.getContext('webgl2', {
        antialias: true,
        powerPreference: 'low-power',
      });
      if (context) this.build(context).catch(() => this.scene.set(undefined));
    });
  }

  protected point(id: string | null): void {
    if (!this.interactive()) return;
    this.pointed.set(id);
    this.scene()?.lift(id);
  }

  protected grab(event: PointerEvent, id: string): void {
    if (event.button !== 0 || !event.isPrimary) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.grabbed = { id, x: event.clientX, y: event.clientY };
  }

  protected move(event: PointerEvent): void {
    const [view, grabbed] = [this.view(), this.grabbed];
    if (!view || !grabbed) return;
    const moved = Math.hypot(event.clientX - grabbed.x, event.clientY - grabbed.y);
    if (!this.drag() && moved < DRAG_THRESHOLD) return;
    const bounds = this.host.getBoundingClientRect();
    const spot = unproject(view, event.clientX - bounds.left, event.clientY - bounds.top);
    const personId = this.people()[nearestSeat(spot, this.seats())]?.id ?? null;
    this.drag.set({ id: grabbed.id, spot, personId });
    this.scene()?.drag(grabbed.id, spot);
  }

  protected drop(): void {
    const drag = this.drag();
    this.letGo();
    if (!drag) return;
    this.justDropped = true;
    setTimeout(() => (this.justDropped = false));
    const thing = this.things().find(({ id }) => id === drag.id);
    const person = this.people().find(({ id }) => id === drag.personId);
    if (thing && person) this.dropped.emit({ thing, person });
  }

  protected letGo(): void {
    const id = this.grabbed?.id;
    const home = this.placedThings().find((thing) => thing.id === id);
    if (id && home) this.scene()?.release(id, home.spot);
    this.grabbed = null;
    this.drag.set(null);
  }

  protected pickThing(id: string): void {
    if (!this.justDropped) this.thingPicked.emit(id);
  }

  private measure(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    const padding = getComputedStyle(this.host);
    const [left, top] = [parseFloat(padding.paddingLeft) || 0, parseFloat(padding.paddingTop) || 0];
    this.view.set(
      frameTable(width, height, {
        left,
        top,
        width: width - left - (parseFloat(padding.paddingRight) || 0),
        height: height - top - (parseFloat(padding.paddingBottom) || 0),
      }),
    );
  }

  private async build(context: WebGL2RenderingContext): Promise<void> {
    const [{ createTableScene }] = await Promise.all([
      import('./scene'),
      document.fonts.load("92px 'Chicle'"),
    ]);
    const closed = this.closed.signal;
    if (closed.aborted) return;
    const canvas = this.canvas().nativeElement;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = createTableScene(canvas, context, still);
    const watching = new IntersectionObserver(([entry]) => scene.run(entry.isIntersecting));
    watching.observe(this.host);
    closed.addEventListener('abort', () => {
      watching.disconnect();
      scene.dispose();
    });
    canvas.addEventListener('webglcontextlost', () => this.scene.set(undefined), { signal: closed });
    this.scene.set(scene);
  }
}
