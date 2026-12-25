// The registrar closes a section by setting its capacity to 0: whoever is in it
// stays, nobody else gets in. A section that never had seats is also 0, but
// with nobody enrolled: its capacity just isn't published.

export interface SeatNumbers { enr: number, cap: number }

export const isClosed = (s: SeatNumbers) => s.cap === 0 && s.enr > 0;

/** Nobody can join: every seat taken, or closed. */
export const isFull = (s: SeatNumbers) => isClosed(s) || (s.cap > 0 && s.enr >= s.cap);
