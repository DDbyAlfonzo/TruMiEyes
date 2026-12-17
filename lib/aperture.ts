/** Geometry for the lens blades. Pure, so it can be tested without a browser. */
export const BLADES = 9;
const STEP = (2 * Math.PI) / BLADES;
const TWIST = 1.25;
/** Points along each side of a blade, from the opening out to the barrel. */
export const BLADE_POINTS = 7;

/**
 * One blade, as two sides running from the opening out to radius `rim`. The other eight are the same shape
 * turned by 40°, and together they fill the ring around the opening without gaps or overlaps.
 * `open` goes from 0 (shut) to 1 (opening of radius `wide`).
 */
export function bladeSides(open: number, wide: number, rim: number) {
  const radius = Math.max(0, Math.min(1, open)) * wide;
  const turn = (1 - open) * TWIST;
  const side = (i: number) => {
    const x = radius * Math.cos(turn + i * STEP);
    const y = radius * Math.sin(turn + i * STEP);
    // Along the opening's edge that ends at this corner, carried on outwards.
    const angle = turn + (i - 1) * STEP + STEP / 2 + Math.PI / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const along = x * dx + y * dy;
    const reach = -along + Math.sqrt(Math.max(0, along * along - radius * radius + rim * rim));
    return Array.from({ length: BLADE_POINTS }, (_, k): [number, number] => {
      const t = (k / (BLADE_POINTS - 1)) * reach;
      return [x + dx * t, y + dy * t];
    });
  };
  return [side(0), side(1)] as const;
}

/** How far the lens opens as a client types their code: a sliver at first, the whole photo at the end. */
export const openForCode = (typed: number, length: number) => 0.2 + 0.8 * (Math.max(0, Math.min(typed, length)) / length);
