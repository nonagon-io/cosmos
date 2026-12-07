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

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Whether the line from `from` toward `to` passes through a disk: a slab `halfH` thick either side of its plane
 * (square to `normal`, a unit vector) out to radius `r`, round `centre`, before it gets to `to`; inside `hole` the
 * disk is not there.
 */
function throughDisk(from: V3, to: V3, centre: V3, normal: V3, r: number, halfH: number, hole: number) {
  const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const o: V3 = [from[0] - centre[0], from[1] - centre[1], from[2] - centre[2]];
  // along the normal: the stretch of the line, 0 at `from` and 1 at `to`, inside the slab
  const oz = dot(o, normal);
  const dz = dot(d, normal);
  let t0 = 0;
  let t1 = 1;
  if (Math.abs(dz) < 1e-12) {
    if (Math.abs(oz) > halfH) {
      return false;
    }
  } else {
    const a = (-halfH - oz) / dz;
    const b = (halfH - oz) / dz;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 >= t1) {
    return false;
  }
  // across it: where the line is within r of the axis, and outside the hole, during that stretch
  const op: V3 = [o[0] - oz * normal[0], o[1] - oz * normal[1], o[2] - oz * normal[2]];
  const dp: V3 = [d[0] - dz * normal[0], d[1] - dz * normal[1], d[2] - dz * normal[2]];
  const A = dot(dp, dp);
  const B = 2 * dot(op, dp);
  const within = (rad: number): [number, number] | null => {
    const C = dot(op, op) - rad * rad;
    if (A < 1e-24) {
      return C <= 0 ? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY] : null;
    }
    const q = B * B - 4 * A * C;
    if (q < 0) {
      return null;
    }
    const s = Math.sqrt(q);
    return [(-B - s) / (2 * A), (-B + s) / (2 * A)];
  };
  const outer = within(r);
  if (!outer) {
    return false;
  }
  const u0 = Math.max(t0, outer[0]);
  const u1 = Math.min(t1, outer[1]);
  if (u0 >= u1) {
    return false;
  }
  const inner = hole > 0 ? within(hole) : null;
  // all of the stretch in the hole: nothing in the way
  return !(inner && inner[0] <= u0 && inner[1] >= u1);
}

/**
 * How much of a star's light, its disc darkening to the edge by `u`, a disk (as `throughDisk`) hides from a viewer
 * at `eye`, sampling the face of the star turned to the viewer at about as many points as an `N` by `N` grid.
 */
export function diskHides(
  eye: V3,
  star: V3,
  rStar: number,
  u: number,
  centre: V3,
  normal: V3,
  r: number,
  halfH: number,
  hole: number,
  N = 28,
) {
  const v: V3 = [eye[0] - star[0], eye[1] - star[1], eye[2] - star[2]];
  const len = Math.hypot(...v);
  const z: V3 = [v[0] / len, v[1] / len, v[2] / len];
  const x0: V3 = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const k = dot(x0, z);
  const xl = Math.hypot(x0[0] - k * z[0], x0[1] - k * z[1], x0[2] - k * z[2]);
  const x: V3 = [(x0[0] - k * z[0]) / xl, (x0[1] - k * z[1]) / xl, (x0[2] - k * z[2]) / xl];
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  // spread evenly over the disc on a sunflower spiral, which no straight edge lines up with
  const n = Math.round((N * N * Math.PI) / 4);
  const turn = Math.PI * (3 - Math.sqrt(5));
  let all = 0;
  let cut = 0;
  for (let k = 0; k < n; k++) {
    const rr = (k + 0.5) / n;
    const rho = Math.sqrt(rr);
    const a = rho * Math.cos(k * turn);
    const b = rho * Math.sin(k * turn);
    const w = 1 - u * (1 - Math.sqrt(1 - rr));
    all += w;
    const p: V3 = [0, 1, 2].map((c) => star[c] + rStar * (a * x[c] + b * y[c])) as V3;
    if (throughDisk(eye, p, centre, normal, r, halfH, hole)) {
      cut += w;
    }
  }
  return cut / all;
}
