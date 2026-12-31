export interface Spot {
  x: number;
  z: number;
}

export interface Placed extends Spot {
  scale: number;
  turn: number;
}

export interface Tie {
  from: Spot;
  to: Spot;
}

export interface Stage {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface View {
  left: number;
  right: number;
  width: number;
  height: number;
  distance: number;
  shiftX: number;
  shiftY: number;
  halfWidth: number;
  halfDepth: number;
}

export interface Pixel {
  x: number;
  y: number;
  unit: number;
}

export const FIELD_OF_VIEW = 28;
export const PITCH = 0.95;
export const COASTER_RADIUS = 0.62;

const RING_AREA = 8;
const RING_MARGIN = 0.72;
const COASTER_GAP = 1.42;
const THING_ROOM = 1.3;
const LABEL_GAP = 2;

const REACH = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
const [SIN, COS] = [Math.sin(PITCH), Math.cos(PITCH)];
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function frameTable(width: number, height: number, stage: Stage): View {
  const halfWidth = clamp(Math.sqrt((RING_AREA * stage.width) / stage.height), 2.1, 4.2);
  const halfDepth = RING_AREA / halfWidth;
  const [left, right] = [stage.left, stage.left + stage.width];
  const view: View = {
    left,
    right,
    width,
    height,
    distance: 0,
    shiftX: 0,
    shiftY: 0,
    halfWidth,
    halfDepth,
  };
  const [edgeX, edgeZ] = [halfWidth + RING_MARGIN, halfDepth + RING_MARGIN];
  let [near, far] = [4, 60];
  for (let step = 0; step < 24; step++) {
    view.distance = (near + far) / 2;
    const front = project(view, { x: edgeX, z: edgeZ });
    const back = project(view, { x: 0, z: -edgeZ });
    const fits = (front.x - width / 2) * 2 <= stage.width && front.y - back.y <= stage.height;
    if (fits) far = view.distance;
    else near = view.distance;
  }
  const middle = (project(view, { x: 0, z: edgeZ }).y + project(view, { x: 0, z: -edgeZ }).y) / 2;
  view.shiftX = stage.left + stage.width / 2 - width / 2;
  view.shiftY = stage.top + stage.height / 2 - middle;
  return view;
}

export function project(view: View, { x, z }: Spot, y = 0): Pixel {
  const depth = view.distance - y * SIN - z * COS;
  const unit = view.height / (2 * REACH * depth);
  return {
    x: view.width / 2 + x * unit + view.shiftX,
    y: view.height / 2 - (y * COS - z * SIN) * unit + view.shiftY,
    unit,
  };
}

export function unproject(view: View, x: number, y: number): Spot {
  const pixel = view.height / (2 * REACH);
  const right = (x - view.shiftX - view.width / 2) / pixel;
  const up = (view.height / 2 - (y - view.shiftY)) / pixel;
  const drop = SIN - up * COS;
  const along = (view.distance * SIN) / drop;
  return { x: right * along, z: view.distance * COS - along * (COS + up * SIN) };
}

function ringPoint(view: View, angle: number): Spot {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const squareness = (Math.abs(cos) ** 3.2 + Math.abs(sin) ** 3.2) ** (-1 / 3.2);
  return { x: -sin * squareness * view.halfWidth, z: cos * squareness * view.halfDepth };
}

export function seatSpots(view: View, count: number): Placed[] {
  const steps = 360;
  const points = Array.from({ length: steps + 1 }, (_, step) =>
    ringPoint(view, (step / steps) * Math.PI * 2),
  );
  const lengths = [0];
  for (let step = 1; step <= steps; step++) {
    const [from, to] = [points[step - 1], points[step]];
    lengths.push(lengths[step - 1] + Math.hypot(to.x - from.x, to.z - from.z));
  }
  const around = lengths[steps];
  const scale = Math.min(1, around / (count * COASTER_GAP));
  return Array.from({ length: count }, (_, seat) => {
    const step = lengths.findIndex((length) => length >= (seat / count) * around);
    return { ...points[step], scale, turn: Math.sin(seat * 2.4) * 0.12 };
  });
}

export function labelRooms(
  view: View,
  seats: { x: number; y: number; size: number }[],
  labelHeight: number,
): number[] {
  return seats.map(({ x, y, size }, seat) => {
    const beside = seats
      .filter((other, index) => index !== seat && Math.abs(other.y - y) < labelHeight)
      .map((other) => Math.abs(other.x - x) - LABEL_GAP);
    return Math.max(size, Math.min(2 * (x - view.left), 2 * (view.right - x), ...beside));
  });
}

export function thingSpots(view: View, count: number): Placed[] {
  if (count === 0) return [];
  const [width, depth] = [(view.halfWidth - 1.05) * 2, (view.halfDepth - 0.95) * 2];
  const columns = clamp(Math.round(Math.sqrt((count * width) / depth)), 1, count);
  const rows = Math.ceil(count / columns);
  const [cellX, cellZ] = [width / columns, depth / rows];
  const scale = clamp(Math.min(cellX, cellZ) / THING_ROOM, 0.55, 1.15);
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const inRow = Math.min(columns, count - row * columns);
    const column = (index % columns) + (columns - inRow) / 2;
    return {
      x: (column + 0.5) * cellX - width / 2 + Math.sin(index * 5.1) * cellX * 0.07,
      z: (row + 0.5) * cellZ - depth / 2 + Math.cos(index * 3.7) * cellZ * 0.07 + 0.1,
      scale,
      turn: Math.sin(index * 1.9) * 0.5,
    };
  });
}

export function tie(from: Placed, to: Placed, reach = 0.36): Tie {
  const [x, z] = [to.x - from.x, to.z - from.z];
  const length = Math.hypot(x, z) || 1;
  const [start, end] = [reach * from.scale, length - COASTER_RADIUS * to.scale * 0.86];
  const along = (distance: number): Spot => ({
    x: from.x + (x / length) * distance,
    z: from.z + (z / length) * distance,
  });
  return { from: along(start), to: along(Math.max(start, end)) };
}

export function nearestSeat(spot: Spot, seats: Placed[]): number {
  return seats.findIndex(
    ({ x, z, scale }) => Math.hypot(spot.x - x, spot.z - z) <= COASTER_RADIUS * scale * 1.35,
  );
}
