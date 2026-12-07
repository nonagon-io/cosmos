/** A star whose light we see change: its apparent V magnitude on a day (days from J2000), and over how long it
 * repeats, which sets how much of it the graph shows. */
export interface LightCurve {
  /** NaN where nothing was measured */
  mag: (day: number) => number;
  period: number;
  /** Measured, not worked out from a model. */
  measured?: boolean;
  /** Brightest and faintest the graph runs to, if not what one period from J2000 spans. */
  range?: [number, number];
}

export const LIGHT_CURVES: Record<string, LightCurve> = {};

/**
 * How much of a star of radius `rBack` at `rFront`'s centre distance `d` (all in the same units, on the sky) a
 * nearer star hides, as a share of its light, its disc darkening to the edge with linear limb darkening `u`.
 */
export function hidden(d: number, rBack: number, rFront: number, u: number) {
  if (d >= rBack + rFront) {
    return 0;
  }
  const N = 200;
  let all = 0;
  let cut = 0;
  for (let i = 0; i < N; i++) {
    const rho = ((i + 0.5) / N) * rBack;
    const mu = Math.sqrt(1 - (rho / rBack) ** 2);
    const ring = rho * (1 - u * (1 - mu));
    all += ring;
    // the share of this ring inside the nearer star's disc
    let f: number;
    if (rho + d <= rFront) {
      f = 1;
    } else if (rho >= d + rFront || d >= rho + rFront) {
      f = 0;
    } else {
      const c = (rho * rho + d * d - rFront * rFront) / (2 * rho * d);
      f = Math.acos(Math.max(-1, Math.min(1, c))) / Math.PI;
    }
    cut += ring * f;
  }
  return cut / all;
}
