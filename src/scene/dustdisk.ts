import { BackSide, Color, CylinderGeometry, Matrix4, Mesh, ShaderMaterial, Vector3 } from 'three';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';

/**
 * A disk of dust round a star: as dense right through out to about `radius` and up to about `halfHeight` either
 * side of its plane, thinning to nothing a little past each, so it has no hard surface. `tauUp` is how much light
 * it stops straight through from face to face, as an optical depth; edge on, through many times as much dust, it
 * stops all of it.
 */
export interface DustDisk {
  radius: number;
  halfHeight: number;
  tauUp: number;
  color: string;
}

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// where the dust thins out, as shares of the radius and the half height
const R_IN = 0.85;
const R_OUT = 1.08;
const H_IN = 0.7;
const H_OUT = 1.3;

/** How dense the dust is, `r` out from the axis and `z` from the plane, as optical depth per AU. */
function density(d: DustDisk, r: number, z: number) {
  const across = 1 - smooth(R_IN * d.radius, R_OUT * d.radius, r);
  const up = 1 - smooth(H_IN * d.halfHeight, H_OUT * d.halfHeight, Math.abs(z));
  return (d.tauUp / (2 * d.halfHeight)) * across * up;
}

/**
 * The optical depth of the dust between `from` and `to`, the disk at `centre` with its axis along `normal`, a unit
 * vector, in `steps` along the stretch of the line inside it.
 */
export function dustDepth(d: DustDisk, from: V3, to: V3, centre: V3, normal: V3, steps = 24) {
  const dir: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const o: V3 = [from[0] - centre[0], from[1] - centre[1], from[2] - centre[2]];
  const oz = dot(o, normal);
  const dz = dot(dir, normal);
  const H = H_OUT * d.halfHeight;
  const R = R_OUT * d.radius;
  let t0 = 0;
  let t1 = 1;
  if (Math.abs(dz) < 1e-12) {
    if (Math.abs(oz) > H) {
      return 0;
    }
  } else {
    const a = (-H - oz) / dz;
    const b = (H - oz) / dz;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  const op: V3 = [o[0] - oz * normal[0], o[1] - oz * normal[1], o[2] - oz * normal[2]];
  const dp: V3 = [dir[0] - dz * normal[0], dir[1] - dz * normal[1], dir[2] - dz * normal[2]];
  const A = dot(dp, dp);
  const B = 2 * dot(op, dp);
  const C = dot(op, op) - R * R;
  if (A < 1e-24) {
    if (C > 0) {
      return 0;
    }
  } else {
    const q = B * B - 4 * A * C;
    if (q < 0) {
      return 0;
    }
    const s = Math.sqrt(q);
    t0 = Math.max(t0, (-B - s) / (2 * A));
    t1 = Math.min(t1, (-B + s) / (2 * A));
  }
  if (t0 >= t1) {
    return 0;
  }
  const len = Math.hypot(...dir) * (t1 - t0);
  let tau = 0;
  for (let k = 0; k < steps; k++) {
    const t = t0 + ((k + 0.5) / steps) * (t1 - t0);
    const z = oz + t * dz;
    const r = Math.hypot(op[0] + t * dp[0], op[1] + t * dp[1], op[2] + t * dp[2]);
    tau += density(d, r, z);
  }
  return (tau * len) / steps;
}

/**
 * How much of a star's light, its disc darkening to the edge by `u`, the dust stops on its way to `eye`, sampling
 * the face of the star turned to it at about as many points as an `N` by `N` grid.
 */
export function dustHides(
  d: DustDisk,
  eye: V3,
  star: V3,
  rStar: number,
  u: number,
  centre: V3,
  normal: V3,
  N = 28,
) {
  const v: V3 = [eye[0] - star[0], eye[1] - star[1], eye[2] - star[2]];
  const len = Math.hypot(...v);
  const z: V3 = [v[0] / len, v[1] / len, v[2] / len];
  const x0: V3 = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const k0 = dot(x0, z);
  const xl = Math.hypot(x0[0] - k0 * z[0], x0[1] - k0 * z[1], x0[2] - k0 * z[2]);
  const x: V3 = [(x0[0] - k0 * z[0]) / xl, (x0[1] - k0 * z[1]) / xl, (x0[2] - k0 * z[2]) / xl];
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  // spread evenly over the disc on a sunflower spiral, which no straight edge lines up with
  const n = Math.round((N * N * Math.PI) / 4);
  const turn = Math.PI * (3 - Math.sqrt(5));
  let all = 0;
  let through = 0;
  for (let k = 0; k < n; k++) {
    const rr = (k + 0.5) / n;
    const rho = Math.sqrt(rr);
    const a = rho * Math.cos(k * turn);
    const b = rho * Math.sin(k * turn);
    const w = 1 - u * (1 - Math.sqrt(1 - rr));
    all += w;
    const p: V3 = [0, 1, 2].map((c) => star[c] + rStar * (a * x[c] + b * y[c])) as V3;
    through += w * Math.exp(-dustDepth(d, eye, p, centre, normal, 12));
  }
  return 1 - through / all;
}

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform mat4 toLocal;
varying vec3 vLocal;
varying vec3 vCam;
void main() {
  vLocal = position;
  vCam = (toLocal * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float radius;
uniform float halfHeight;
uniform float tauUp;
uniform vec3 color;
uniform vec3 toLight;
varying vec3 vLocal;
varying vec3 vCam;
float hash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float density(vec3 p) {
  float r = length(p.xz);
  float across = 1.0 - smoothstep(${R_IN} * radius, ${R_OUT} * radius, r);
  float up = 1.0 - smoothstep(${H_IN} * halfHeight, ${H_OUT} * halfHeight, abs(p.y));
  return tauUp / (2.0 * halfHeight) * across * up;
}
void main() {
  ${LOGDEPTH_FRAG}
  // through the dust from the camera to the far side of the box round it
  vec3 dir = vLocal - vCam;
  float far = length(dir);
  dir /= far;
  float R = ${R_OUT} * radius;
  float H = ${H_OUT} * halfHeight;
  float t0 = 0.0;
  float t1 = far;
  if (abs(dir.y) > 1e-6) {
    float a = (-H - vCam.y) / dir.y;
    float b = (H - vCam.y) / dir.y;
    t0 = max(t0, min(a, b));
    t1 = min(t1, max(a, b));
  }
  float A = dot(dir.xz, dir.xz);
  float B = 2.0 * dot(vCam.xz, dir.xz);
  float C = dot(vCam.xz, vCam.xz) - R * R;
  float q = B * B - 4.0 * A * C;
  if (q < 0.0 || A < 1e-12) discard;
  t0 = max(t0, (-B - sqrt(q)) / (2.0 * A));
  t1 = min(t1, (-B + sqrt(q)) / (2.0 * A));
  if (t0 >= t1) discard;
  const int STEPS = 64;
  float dt = (t1 - t0) / float(STEPS);
  float through = 1.0;
  vec3 light = vec3(0.0);
  for (int k = 0; k < STEPS; k++) {
    vec3 p = vCam + dir * (t0 + (float(k) + 0.5) * dt);
    // clumps, for the look of it: the eclipse is worked out from the smooth density
    float rho = density(p) * (0.55 + 0.9 * noise(p * (6.0 / radius)));
    float a = 1.0 - exp(-rho * dt);
    // lit from the star outside it, more toward its side and less deep inside
    float r = length(p.xz);
    float side = 0.5 + 0.5 * dot(normalize(vec3(p.x, 0.0, p.z) + 1e-6), toLight);
    float lit = 0.04 + 0.6 * side * side * smoothstep(0.3 * radius, ${R_OUT} * radius, r);
    light += through * a * color * lit;
    through *= 1.0 - a;
    if (through < 0.003) break;
  }
  gl_FragColor = vec4(light / max(1.0 - through, 1e-4), 1.0 - through);
  #include <colorspace_fragment>
}
`;

/** The dust drawn: seen through, edge on or not, as dark as the dust in the way makes it. */
export function dustMesh(d: DustDisk) {
  const m = new Mesh(
    new CylinderGeometry(R_OUT * d.radius, R_OUT * d.radius, 2 * H_OUT * d.halfHeight, 96, 1),
    new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        toLocal: { value: new Matrix4() },
        radius: { value: d.radius },
        halfHeight: { value: d.halfHeight },
        tauUp: { value: d.tauUp },
        color: { value: new Color(d.color) },
        toLight: { value: new Vector3(1, 0, 0) },
      },
      transparent: true,
      depthWrite: false,
      // the far side, so it is drawn even with the camera inside it
      side: BackSide,
    }),
  );
  m.onBeforeRender = () => {
    m.updateMatrixWorld();
    (m.material as ShaderMaterial).uniforms.toLocal.value.copy(m.matrixWorld).invert();
  };
  return m;
}

/** The direction to `light` in the dust's own frame, to light it from that side. */
export function lightDust(m: Mesh, light: Vector3) {
  const local = m.worldToLocal(m.parent ? m.parent.localToWorld(light.clone()) : light.clone());
  local.y = 0;
  (m.material as ShaderMaterial).uniforms.toLight.value.copy(local.normalize());
}
