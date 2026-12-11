// Shared shader pieces. Every custom material includes the log depth chunks, because the scene spans
// from metres to light years and a linear depth buffer can't hold that.

export const LOGDEPTH_VERT_PARS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
`;

export const LOGDEPTH_VERT = /* glsl */ `
#include <logdepthbuf_vertex>
`;

export const LOGDEPTH_FRAG_PARS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
`;

export const LOGDEPTH_FRAG = /* glsl */ `
#include <logdepthbuf_fragment>
`;

/** Kepler's equation for one orbit given as (a, e, i) and (node, argument of perihelion, M at J2000), degrees. */
export const KEPLER = /* glsl */ `
vec3 keplerPosition(vec3 el1, vec3 el2, float day) {
  float a = el1.x;
  float e = el1.y;
  float inc = radians(el1.z);
  float node = radians(el2.x);
  float w = radians(el2.y);
  float n = 0.01720209895 / pow(a, 1.5);
  float m = mod(radians(el2.z) + n * day, 6.28318530718);
  if (m > 3.14159265359) m -= 6.28318530718;
  float ea = e < 0.8 ? m : 3.14159265359 * sign(m);
  for (int k = 0; k < 12; k++) {
    ea -= (ea - e * sin(ea) - m) / (1.0 - e * cos(ea));
  }
  float px = a * (cos(ea) - e);
  float py = a * sqrt(1.0 - e * e) * sin(ea);
  float cw = cos(w), sw = sin(w), cn = cos(node), sn = sin(node), ci = cos(inc), si = sin(inc);
  float x = px * cw - py * sw;
  float y = px * sw + py * cw;
  return vec3(x * cn - y * ci * sn, x * sn + y * ci * cn, y * si);
}
`;

// A star's point, from its flux against a magnitude 0 star. Past 9 px the star is still far too small to show as
// a disk, but the glare round it keeps growing with its light, slowly, as in an eye or a camera.
export const STAR_SIZE = /* glsl */ `
float starSize(float flux) {
  return flux < 42.0 ? max(1.6 + 2.4 * pow(flux, 0.3), 1.6) : min(9.0 * pow(flux / 42.0, 0.12), 240.0);
}
`;

// How bright a star's point is `d` (0..1) from its middle, `size` across in px: a core a few px across and,
// once there is room, a halo falling off about as 1/r^2.
export const STAR_GLARE = /* glsl */ `
float starGlare(float d, float size) {
  if (size < 9.0) return exp(-d * d * 5.0);
  float r = d * size * 0.5;
  float c = max(2.2, 0.08 * size);
  float halo = smoothstep(9.0, 30.0, size) * 0.8 * pow(1.0 + r * r / (c * c), -1.1) * (1.0 - smoothstep(0.5, 1.0, d));
  return min(exp(-r * r / (c * c)) + halo, 1.0);
}
`;

/**
 * extinction(s): visual extinction in magnitudes from the camera to a star `s`, both in pc from Sgr A*, through
 * the Galaxy's dust. Needs the uniforms declared here: `cam` (pc from Sgr A*), `gpole` (the Galaxy's pole) and
 * `dust` (magnitudes per pc in the plane).
 */
export const EXTINCTION = /* glsl */ `
uniform vec3 cam;
uniform vec3 gpole;
uniform float dust;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float clouds(vec3 x) {
  float v = 0.0;
  float a = 0.5;
  for (int k = 0; k < 3; k++) {
    v += a * noise(x);
    x = x * 2.03 + 17.1;
    a *= 0.5;
  }
  return v;
}

// Visual extinction in magnitudes between the camera and a star, both in pc from Sgr A*. The dust is a layer
// along the Galactic plane, thinning as exp(-|z|/H), cut off at the disk's edge and broken into clouds
const float H = 100.0;
const float EDGE = 15000.0;
const float STEP = 600.0;
const float REACH = 5000.0;
// the integral of exp(-|z|/H) along a straight stretch of path, z running from z0 to z1
float layer(float z0, float z1, float len) {
  float dz = z1 - z0;
  return abs(dz) < 0.01 * H
    ? len * exp(-abs(z0 + z1) * 0.5 / H)
    : len * (sign(z1) * (1.0 - exp(-abs(z1) / H)) - sign(z0) * (1.0 - exp(-abs(z0) / H))) * H / dz;
}
float extinction(vec3 s) {
  vec3 d = s - cam;
  float len = length(d);
  vec3 u = d / len;
  float b = dot(cam, u);
  float c = dot(cam, cam) - EDGE * EDGE;
  float disc = b * b - c;
  if (disc <= 0.0) return 0.0;
  float t0 = max(0.0, -b - sqrt(disc));
  if (t0 >= len) return 0.0;
  len -= t0;
  vec3 a = cam + u * t0;
  float z0 = dot(a, gpole);
  float z1 = dot(s, gpole);
  float slope = (z1 - z0) / len;
  float reach = min(len, REACH);
  // The clouds stay put as the camera moves: they're sampled on planes across the ray at fixed places in
  // space, each standing for the stretch of path around it. Past REACH the dust is left smooth
  float o = dot(a, u);
  float first = ceil(o / STEP) * STEP - o - STEP;
  float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float t = first + float(i) * STEP;
    float lo = max(0.0, t - 0.5 * STEP);
    float hi = min(reach, t + 0.5 * STEP);
    if (hi <= lo) continue;
    float f = smoothstep(0.48, 0.62, clouds((a + u * t) / 200.0)) * smoothstep(0.0, 400.0, t);
    sum += layer(z0 + slope * lo, z0 + slope * hi, hi - lo) * (0.15 + 3.5 * f);
  }
  sum += layer(z0 + slope * reach, z1, len - reach) * 1.0;
  return dust * sum;
}
`;
