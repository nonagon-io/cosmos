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
