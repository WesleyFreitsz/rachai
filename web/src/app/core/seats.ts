export interface Seat {
  personId: string;
  token: string;
}

const keyOf = (secret: string) => `rachai:${secret}`;

export function readSeat(secret: string): Seat | null {
  try {
    const seat = JSON.parse(localStorage.getItem(keyOf(secret)) ?? 'null') as Partial<Seat> | null;
    return seat?.personId && seat.token ? { personId: seat.personId, token: seat.token } : null;
  } catch {
    return null;
  }
}

export function keepSeat(secret: string, seat: Seat | null): void {
  try {
    if (seat) localStorage.setItem(keyOf(secret), JSON.stringify(seat));
    else localStorage.removeItem(keyOf(secret));
  } catch {
    return;
  }
}
