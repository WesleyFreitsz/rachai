import {
  COASTER_RADIUS,
  frameTable,
  labelRooms,
  nearestSeat,
  project,
  seatSpots,
  thingSpots,
  unproject,
} from './layout';

const views = [
  { name: 'computador', width: 1440, height: 900, stage: { left: 24, top: 118, width: 944, height: 670 } },
  { name: 'celular', width: 360, height: 432, stage: { left: 8, top: 88, width: 344, height: 320 } },
];

describe.each(views)('mesa no $name', ({ width, height, stage }) => {
  const view = frameTable(width, height, stage);

  it('solta o item no ponto da madeira que está debaixo do dedo', () => {
    for (const spot of [
      { x: 0, z: 0 },
      { x: 1.4, z: -1.1 },
      { x: -2, z: 1.3 },
    ]) {
      const { x, y } = project(view, spot);
      const back = unproject(view, x, y);
      expect(back.x).toBeCloseTo(spot.x, 6);
      expect(back.z).toBeCloseTo(spot.z, 6);
    }
  });

  it.each([1, 5, 20])('cabem %i bolachas sem sair da mesa, e cada uma recebe o que cai nela', (count) => {
    const seats = seatSpots(view, count);
    expect(seats).toHaveLength(count);
    for (const [index, seat] of seats.entries()) {
      const { x, y } = project(view, seat);
      expect(x).toBeGreaterThan(stage.left);
      expect(x).toBeLessThan(stage.left + stage.width);
      expect(y).toBeGreaterThan(stage.top);
      expect(y).toBeLessThan(stage.top + stage.height);
      expect(nearestSeat(seat, seats)).toBe(index);
    }
  });

  it.each([2, 5, 8, 10])(
    'com %i pessoas cabe nome de dez letras sem sair da tela nem cobrir o do lado',
    (count) => {
      const tenLetters = 72;
      const labelHeight = 26;
      const seats = seatSpots(view, count).map((seat) => {
        const { x, y, unit } = project(view, seat);
        return { x, y, size: COASTER_RADIUS * 2 * seat.scale * unit };
      });
      const rooms = labelRooms(view, seats, labelHeight);
      for (const [index, { x, y }] of seats.entries()) {
        const half = rooms[index] / 2;
        expect(rooms[index]).toBeGreaterThanOrEqual(tenLetters);
        expect(x - half).toBeGreaterThanOrEqual(stage.left - 0.001);
        expect(x + half).toBeLessThanOrEqual(stage.left + stage.width + 0.001);
        for (const [other, seat] of seats.entries()) {
          if (other <= index || Math.abs(seat.y - y) >= labelHeight) continue;
          expect(Math.abs(seat.x - x)).toBeGreaterThan(half + rooms[other] / 2);
        }
      }
    },
  );

  it('nenhum item nasce em cima de uma bolacha', () => {
    const seats = seatSpots(view, 5);
    for (const spot of thingSpots(view, 14)) expect(nearestSeat(spot, seats)).toBe(-1);
  });
});
