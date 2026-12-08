import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  type Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  ShaderMaterial,
} from 'three';
import type { Vec } from '../astro/kepler';
import { LOGDEPTH_FRAG, LOGDEPTH_FRAG_PARS, LOGDEPTH_VERT, LOGDEPTH_VERT_PARS } from './glsl';
import { AU_PER_LY } from './stars';

/** Lines of latitude and longitude round a centre, each point `reach` of its direction out from it. */
function linePoints(reach: (d: Vec) => number, n = 6) {
  const pts: number[] = [];
  const seg = 96;
  const at = (d: Vec) => {
    const r = reach(d);
    pts.push(d[0] * r, d[1] * r, d[2] * r);
  };
  const ring = (f: (a: number) => Vec) => {
    for (let i = 0; i < seg; i++) {
      at(f((i / seg) * 2 * Math.PI));
      at(f(((i + 1) / seg) * 2 * Math.PI));
    }
  };
  for (let k = 1; k < n; k++) {
    const lat = (k / n) * Math.PI - Math.PI / 2;
    ring((a) => [Math.cos(lat) * Math.cos(a), Math.cos(lat) * Math.sin(a), Math.sin(lat)]);
  }
  for (let k = 0; k < n; k++) {
    const lon = (k / n) * Math.PI;
    ring((a) => [Math.cos(a) * Math.cos(lon), Math.cos(a) * Math.sin(lon), Math.sin(a)]);
  }
  return new Float32Array(pts);
}

/** A faint sphere of lines of latitude and longitude, `radius` AU across from its centre. */
export function sphereLines(radius: number) {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(
      linePoints(() => radius),
      3,
    ),
  );
  g.computeBoundingSphere();
  const l = new LineSegments(
    g,
    new LineBasicMaterial({ color: '#8fb4ff', transparent: true, opacity: 0.32, depthWrite: false }),
  );
  l.frustumCulled = false;
  return l;
}

const OBLIQUITY = 23.4392911 * MathUtils.DEG2RAD;
const COLOR = '#8fb4ff';
const FOCUS_COLOR = '#c4de54';

// a see-through shell: faint where it faces the camera, brighter where it turns away, so its outline and folds show
const SHELL_VERT = /* glsl */ `
${LOGDEPTH_VERT_PARS}
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  ${LOGDEPTH_VERT}
}
`;

const SHELL_FRAG = /* glsl */ `
${LOGDEPTH_FRAG_PARS}
uniform vec3 color;
uniform float opacity;
varying vec3 vN;
varying vec3 vV;
void main() {
  ${LOGDEPTH_FRAG}
  float edge = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  gl_FragColor = vec4(color, opacity * (0.04 + 0.96 * pow(edge, 3.0)));
  #include <colorspace_fragment>
}
`;

/**
 * The edge of a region drawn as such a sphere, for the Areas layer: a void, say, that has nothing else to show it.
 * With an `outline` its measured shape instead, from data/<outline>.json, loaded the first time it shows: either
 * its reach in light years on a grid of RA (fast) and Dec from the south pole up, or a surface, `v` vertices in
 * `unit` light years along J2000 axes from its centre and `f` triangles, drawn as a shell.
 */
export class Area {
  private readonly lines: LineSegments;
  private shell?: Mesh<BufferGeometry, ShaderMaterial>;
  private loading = false;

  constructor(
    private readonly parent: Group,
    readonly id: string,
    private readonly radius: number,
    private readonly outline?: string,
  ) {
    this.lines = sphereLines(1);
    parent.add(this.lines);
  }

  private async load() {
    this.loading = true;
    const res = await fetch(`${import.meta.env.BASE_URL}data/${this.outline}.json`);
    if (!res.ok) {
      return;
    }
    const {
      step,
      r,
      unit: u,
      v,
      f,
    } = (await res.json()) as {
      step: number;
      r: number[];
      unit?: number;
      v?: number[];
      f?: number[];
    };
    const unit = this.radius / AU_PER_LY;
    const g = this.lines.geometry;
    if (v && f && u) {
      // J2000 to the scene's ecliptic frame
      const c = Math.cos(OBLIQUITY);
      const s = Math.sin(OBLIQUITY);
      const pts = new Float32Array(v.length);
      for (let i = 0; i < v.length; i += 3) {
        pts[i] = (v[i] * u) / unit;
        pts[i + 1] = ((v[i + 1] * c + v[i + 2] * s) * u) / unit;
        pts[i + 2] = ((-v[i + 1] * s + v[i + 2] * c) * u) / unit;
      }
      const sg = new BufferGeometry();
      sg.setAttribute('position', new BufferAttribute(pts, 3));
      sg.setIndex(f);
      sg.computeVertexNormals();
      this.shell = new Mesh(
        sg,
        new ShaderMaterial({
          vertexShader: SHELL_VERT,
          fragmentShader: SHELL_FRAG,
          uniforms: { color: { value: new Color(COLOR) }, opacity: { value: 0 } },
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
        }),
      );
      this.shell.frustumCulled = false;
      this.shell.visible = false;
      this.parent.add(this.shell);
      return;
    }
    const nLon = 360 / step;
    const nLat = 180 / step + 1;
    const cell = (j: number, k: number) => r[Math.min(j, nLat - 1) * nLon + (k % nLon)];
    const reach = (d: Vec) => {
      // the scene's ecliptic frame back to the RA and Dec of the grid
      const y = d[1] * Math.cos(OBLIQUITY) - d[2] * Math.sin(OBLIQUITY);
      const z = d[1] * Math.sin(OBLIQUITY) + d[2] * Math.cos(OBLIQUITY);
      const ra = (Math.atan2(y, d[0]) * MathUtils.RAD2DEG + 360) % 360;
      const dec = Math.asin(MathUtils.clamp(z, -1, 1)) * MathUtils.RAD2DEG;
      const fj = (dec + 90) / step;
      const fk = ra / step;
      const j = Math.floor(fj);
      const k = Math.floor(fk);
      const u = fk - k;
      const v = fj - j;
      const lo = cell(j, k) * (1 - u) + cell(j, k + 1) * u;
      const hi = cell(j + 1, k) * (1 - u) + cell(j + 1, k + 1) * u;
      return (lo * (1 - v) + hi * v) / unit;
    };
    // more lines than a sphere's, or the lumps fall between them
    g.setAttribute('position', new BufferAttribute(linePoints(reach, 8), 3));
    g.computeBoundingSphere();
  }

  /**
   * `scale` is how much bigger space is than now, for one that moves apart with it; `zoom` how far the camera is
   * from what it is centred on. Zoomed in on a star, a void hundreds of millions of light years off would still
   * fill part of the sky, but with nothing else at its scale in view it looks near, so it waits for the zoom.
   */
  update(pos: Vec, scale: number, camDist: number, zoom: number, show: boolean, focused = false) {
    if (this.outline && show && !this.loading) {
      void this.load();
    }
    const r = this.radius * scale;
    this.lines.position.set(...pos);
    this.lines.scale.setScalar(r);
    const out = camDist / r;
    const k = Math.min(1, Math.max(0, (out - 0.6) / 0.8)) * MathUtils.smoothstep(zoom / r, 0.05, 0.2);
    const on = show && out < 200 && k > 0;
    // the one in focus picked out from those it overlaps
    if (this.shell) {
      this.lines.visible = false;
      this.shell.visible = on;
      this.shell.position.set(...pos);
      this.shell.scale.setScalar(r);
      this.shell.material.uniforms.color.value.set(focused ? FOCUS_COLOR : COLOR);
      this.shell.material.uniforms.opacity.value = (focused ? 0.45 : 0.2) * k;
      return;
    }
    this.lines.visible = on;
    const m = this.lines.material as LineBasicMaterial;
    m.color.set(focused ? FOCUS_COLOR : COLOR);
    m.opacity = (focused ? 0.55 : 0.32) * k;
  }
}
