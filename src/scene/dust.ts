import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Points,
  type Scene,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { AU_PER_LY } from './stars';

// Each layer is a tile of points repeated through space, TILE spacings across; the camera only ever sees
// those within 2 zoom distances of it, which is less than half a tile, so the repeats never show
const TILE = 26;
const COUNT = 50000;

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
uniform float tile;
uniform vec3 shift;
uniform float zoom;
uniform float weight;
uniform float scale;
uniform float time;
varying float vAlpha;
void main() {
  // each speck drifts slowly round where it belongs, on its own pace and phase, a third of a spacing or so,
  // so they float about even with the camera still
  vec3 phase = fract(position * vec3(97.13, 57.71, 31.37)) * 6.2832;
  vec3 pace = 0.12 + 0.22 * fract(position.yzx * vec3(13.7, 71.3, 43.1));
  vec3 p = position + sin(time * pace + phase) * (0.35 / ${TILE.toFixed(1)});
  // where the point is from the camera, taking the nearest of its repeats
  vec3 rel = tile * (fract(p - shift + 0.5) - 0.5);
  float d = length(rel) / zoom;
  // Unlike a star, a speck grows as the camera nears it, and is a soft out-of-focus disc rather than a sharp
  // point, its light spread thinner the bigger it gets
  float px = clamp(5.0 / d, 3.0, 22.0);
  vAlpha = weight * smoothstep(0.06, 0.3, d) * (1.0 - smoothstep(1.1, 2.0, d)) * 3.0 / px;
  vec4 mv = modelViewMatrix * vec4(rel, 1.0);
  gl_PointSize = px * scale;
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform float opacity;
varying float vAlpha;
void main() {
  ${LOGDEPTH_FRAG}
  if (vAlpha < 0.003) discard;
  float d = length(gl_PointCoord - 0.5) * 2.0;
  // flat across with a soft rim, the look of something out of focus, and a dusty brown no star has
  float disc = 1.0 - smoothstep(0.55, 1.0, d);
  gl_FragColor = vec4(0.62, 0.52, 0.42, disc * 0.55 * vAlpha * opacity);
  #include <colorspace_fragment>
}
`;

function rng(seed: number) {
  let s = seed;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Faint specks round the camera so that zooming in shows movement at every scale, where out among the stars
 * there is nothing to see for many powers of ten. Not real: the gas and dust between the stars is far too thin
 * to see. Layers of specks a factor of two apart in spacing take over from each other as the zoom changes, each
 * spaced to a few times less than the camera's distance from what it looks at, and fixed to that, so they slide
 * past as the camera closes in or turns round it.
 */
export class Dust {
  private readonly layers: { points: Points; mat: ShaderMaterial }[] = [];
  private k = 0;
  // in seconds of our time, not the model's, so they drift on when the clock is stopped
  private time = 0;

  constructor(scene: Scene) {
    for (const seed of [0x9e3779b9, 0x85ebca6b]) {
      const r = rng(seed);
      const p = new Float32Array(COUNT * 3);
      for (let i = 0; i < p.length; i++) {
        p[i] = r();
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(p, 3));
      const mat = new ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          tile: { value: 1 },
          shift: { value: new Vector3() },
          zoom: { value: 1 },
          weight: { value: 0 },
          scale: { value: 1 },
          time: { value: 0 },
          opacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      const points = new Points(g, mat);
      points.frustumCulled = false;
      points.visible = false;
      scene.add(points);
      this.layers.push({ points, mat });
    }
  }

  /**
   * `cam` is the camera from what it looks at, `zoom` how far that is, both in AU; `on` is 0..1 for whether
   * there should be any, and `settled` whether what it looks at holds still (not mid-turn in a flight).
   */
  update(dt: number, cam: Vec, zoom: number, pixelRatio: number, on: number, settled: boolean, sparse = 0) {
    this.time += dt;
    this.k = MathUtils.clamp(this.k + dt * (settled ? 1.5 : -4), 0, 1);
    // Stars and the Galaxy show the movement once the camera is a few tens of light years out; out in the halo,
    // with hardly a star near, they do not until the camera is out where the whole Galaxy shows
    const lz = Math.log10(zoom / AU_PER_LY);
    const o =
      on *
      this.k *
      (1 - MathUtils.smoothstep(lz, MathUtils.lerp(1.3, 4.2, sparse), MathUtils.lerp(1.9, 4.6, sparse)));
    const g = Math.log2(zoom / 3);
    const j0 = Math.floor(g);
    const f = MathUtils.smoothstep(g - j0, 0, 1);
    for (const [j, w] of [
      [j0, 1 - f],
      [j0 + 1, f],
    ]) {
      const { points, mat } = this.layers[((j % 2) + 2) % 2];
      points.visible = o * w > 0.005;
      if (!points.visible) {
        continue;
      }
      const tile = 2 ** j * TILE;
      const u = mat.uniforms;
      u.tile.value = tile;
      // in doubles, so the fraction of a tile the camera is through holds however far out it is
      u.shift.value.set(...cam.map((c) => c / tile - Math.floor(c / tile)));
      u.zoom.value = zoom;
      u.weight.value = w;
      u.time.value = this.time;
      u.scale.value = pixelRatio;
      u.opacity.value = o;
      points.position.set(...cam);
    }
  }
}
