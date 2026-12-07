import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  type Group,
  MathUtils,
  Mesh,
  ShaderMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LY_PER_KPC, toEcliptic } from './galaxy';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { AU_PER_LY } from './stars';

const vert = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = mv.xyz;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;

const frag = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
uniform float opacity;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  ${LOGDEPTH_FRAG}
  // brightest where the line of sight grazes the shell, as the dust wall is thickest along it
  float f = 1.0 - abs(dot(normalize(vNormal), normalize(-vView)));
  gl_FragColor = vec4(color * (0.015 + 0.6 * pow(f, 4.0)) * opacity, 1.0);
  #include <colorspace_fragment>
}
`;

/**
 * The inner edge of the Local Bubble's wall of dusty gas, the cavity of hot thin gas some supernovae blew round
 * the Sun over the last 15 million years. Its distance in each direction is measured, from a 3D map of the dust.
 */
export class LocalBubble {
  private mesh: Mesh | null = null;
  private at: Vec = [0, 0, 0];
  private loading = false;
  private readonly mat = new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { color: { value: new Color('#c9895c') }, opacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });

  constructor(private readonly parent: Group) {}

  private async load() {
    this.loading = true;
    const res = await fetch(`${import.meta.env.BASE_URL}data/local-bubble.json`);
    if (!res.ok) {
      return;
    }
    // radii in light years on a grid of galactic longitude (fast) and latitude, from the south pole up
    const { step, r } = (await res.json()) as { step: number; r: number[] };
    const nLon = 360 / step;
    const nLat = 180 / step + 1;
    const pos = new Float32Array(nLon * nLat * 3);
    for (let j = 0; j < nLat; j++) {
      const b = (j * step - 90) * MathUtils.DEG2RAD;
      for (let k = 0; k < nLon; k++) {
        const l = k * step * MathUtils.DEG2RAD;
        const kpc = r[j * nLon + k] / LY_PER_KPC;
        const p = toEcliptic(
          kpc * Math.cos(b) * Math.cos(l),
          kpc * Math.cos(b) * Math.sin(l),
          kpc * Math.sin(b),
        );
        pos.set(p, (j * nLon + k) * 3);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < nLat - 1; j++) {
      for (let k = 0; k < nLon; k++) {
        const a = j * nLon + k;
        const b = j * nLon + ((k + 1) % nLon);
        index.push(a, b, a + nLon, b, b + nLon, a + nLon);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    this.mesh = new Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.position.set(...this.at);
    this.parent.add(this.mesh);
  }

  /** Moves it to `p`, as the Galaxy carries it round. */
  place(p: Vec) {
    this.at = p;
    this.mesh?.position.set(...p);
  }

  /** `sunDist` the camera's from the Sun in AU; `focused` while the bubble is the camera's target. */
  update(on: boolean, sunDist: number, focused: boolean) {
    const ly = sunDist / AU_PER_LY;
    // from well inside it fills the sky, so it comes in as the camera nears its wall, and goes once the
    // Galaxy is in view
    const k = MathUtils.smoothstep(ly, 60, 400) * (1 - MathUtils.smoothstep(ly, 8000, 20000));
    if (on && k > 0 && !this.mesh && !this.loading) {
      void this.load();
    }
    if (!this.mesh) {
      return;
    }
    this.mesh.visible = on && k > 0;
    this.mat.uniforms.opacity.value = k * (focused ? 0.35 : 0.12);
  }
}
