/** Geometry for the lens blades, in a circle of radius 50 centred on 0,0. */
export const BLADES = 9;
const STEP = (2 * Math.PI) / BLADES;
/** Slightly past the rim, so a wide-open lens shows no blades at all. */
const WIDE = 54;
const REACH = 150;
const TWIST = 1.25;

/**
 * One blade. The other eight are the same shape turned by 40°, and together they tile the ring around
 * the opening without gaps or overlaps. `open` goes from 0 (shut) to 1 (wide open).
 */
export function bladePath(open: number) {
  const radius = Math.max(0, Math.min(1, open)) * WIDE;
  const turn = (1 - open) * TWIST;
  const corner = (i: number) => [radius * Math.cos(turn + i * STEP), radius * Math.sin(turn + i * STEP)];
  // Direction of the opening's edge that starts at corner i.
  const edge = (i: number) => turn + i * STEP + STEP / 2 + Math.PI / 2;
  // Each blade edge bends a little, like a real one.
  const ray = (i: number) => {
    const [x, y] = corner(i);
    const angle = edge(i - 1);
    const bend = angle - 0.2;
    return {
      from: [x, y],
      mid: [x + (REACH / 2) * Math.cos(bend), y + (REACH / 2) * Math.sin(bend)],
      to: [x + REACH * Math.cos(angle), y + REACH * Math.sin(angle)],
    };
  };
  const a = ray(0);
  const b = ray(1);
  const p = ([x, y]: number[]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  return `M${p(a.from)}L${p(b.from)}Q${p(b.mid)} ${p(b.to)}L${p(a.to)}Q${p(a.mid)} ${p(a.from)}Z`;
}

/** How far the lens opens as a client types their code: a sliver at first, the whole photo at the end. */
export const openForCode = (typed: number, length: number) => 0.16 + 0.84 * (Math.max(0, Math.min(typed, length)) / length);
