import { frameTable, nearestSeat, project, seatSpots, thingSpots, unproject } from './layout';

const views = [
  { name: 'computador', width: 1440, height: 900, stage: { left: 24, top: 118, width: 944, height: 670 } },
  { name: 'celular', width: 360, height: 460, stage: { left: 8, top: 88, width: 344, height: 348 } },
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

  it('nenhum item nasce em cima de uma bolacha', () => {
    const seats = seatSpots(view, 5);
    for (const spot of thingSpots(view, 14)) expect(nearestSeat(spot, seats)).toBe(-1);
  });
});
