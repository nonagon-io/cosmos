import {
  CubeCamera,
  FramebufferTexture,
  HalfFloatType,
  LinearFilter,
  MathUtils,
  Matrix3,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

const size = new Vector2();

// Each pixel's ray is followed back past the hole and the frame is read where the bent ray points. Lengths are
// in Schwarzschild radii, the hole at the origin. Close in the ray is stepped as in the disk shader (sgra.ts);
// further out, and for the legs before and after the stepped part, the bend of a straight line past a mass
// is added up in closed form: (Rs / b)(s1 / r1 - s0 / r0) between points s0 and s1 along it.
const frag = /* glsl */ `
uniform vec3 center;
uniform float rs;
// tan of half the field of view, across and up: the camera's near and far planes are too far apart for its
// projection matrix to be inverted in 32-bit floats
uniform vec2 halfTan;
uniform vec2 texel;
varying vec2 vUv;

// turns v toward the hole by the bend a straight line from s0 to s1 would pick up
vec3 bend(vec3 p, vec3 v, float s0, float s1) {
  vec3 perp = p - dot(p, v) * v;
  float b = length(perp);
  float a = (s1 / sqrt(b * b + s1 * s1) - s0 / sqrt(b * b + s0 * s0)) / b;
  return normalize(v - perp / b * a);
}

void main() {
  vec3 d = normalize(vec3((vUv * 2.0 - 1.0) * halfTan, -1.0));
  vec3 cam = -center / rs;
  float tc = dot(-cam, d);
  float b = length(cam + d * tc);
  vec3 v;
  if (b < 20.0 && tc > 0.0) {
    float lead = min(tc, 22.0);
    vec3 p = cam + d * (tc - lead);
    v = bend(cam, d, -tc, -lead);
    vec3 l = cross(p, v);
    float h2 = dot(l, l);
    for (int i = 0; i < 260; i++) {
      float r = length(p);
      if (r < 1.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); // falls in: alpha flags black
        return;
      }
      if (r > 24.0 && dot(p, v) > 0.0) break;
      float dt = clamp(0.07 * r, 0.03, 1.2);
      // leapfrog, v left to change length (see the disk shader in hole.ts)
      vec3 vh = v - 1.5 * h2 * p / pow(r, 5.0) * (0.5 * dt);
      p += vh * dt;
      v = vh - 1.5 * h2 * p / pow(length(p), 5.0) * (0.5 * dt);
    }
    v = normalize(v);
    v = bend(p, v, dot(p, v), 1e9);
  } else {
    // b from the camera's own leg on, plus the next order of the full bend, so there is no seam at b = 20
    v = bend(cam, d, -tc, 1e9);
    float full = 1.0 - smoothstep(-0.5, 1.0, -tc / max(length(cam), 1e-6));
    vec3 perp = cam + d * tc;
    v = normalize(v - normalize(perp) * full * 2.9452 / (b * b));
  }
  // Where the ray ends up, stereographically from straight behind the camera, which holds every way it can
  // point, behind the camera too. Kept as the shift from the pixel's own way, so where it is small half floats
  // still hold it to well under a pixel.
  gl_FragColor = vec4(v.xy / (1.0 - v.z) - d.xy / (1.0 - d.z), 0.0, 0.0);
}
`;

// The bend changes slowly across the screen, so it is worked out at half resolution (the stepped rays are what
// cost) and only the shift is spread over the full frame, which is then read sharp. Interpolated by hand: not
// every GPU filters half floats.
const apply = /* glsl */ `
uniform sampler2D map;
uniform sampler2D warp;
uniform samplerCube sky;
uniform float hasSky;
uniform mat3 toWorld;
uniform vec2 warpSize;
uniform vec2 halfTan;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec2 st = vUv * warpSize - 0.5;
  vec2 i = floor(st);
  vec2 f = st - i;
  vec2 px = 1.0 / warpSize;
  vec2 o = (i + 0.5) * px;
  vec4 w = mix(
    mix(texture2D(warp, o), texture2D(warp, o + vec2(px.x, 0.0)), f.x),
    mix(texture2D(warp, o + vec2(0.0, px.y)), texture2D(warp, o + px), f.x),
    f.y);
  vec3 d = normalize(vec3((vUv * 2.0 - 1.0) * halfTan, -1.0));
  vec2 s = d.xy / (1.0 - d.z) + w.xy;
  float k = dot(s, s);
  vec3 v = vec3(2.0 * s, k - 1.0) / (k + 1.0);
  // w.a is 1 where the ray falls into the hole
  float onFrame = 0.0;
  vec2 uv = vUv;
  if (v.z < -1e-4) {
    uv = v.xy / -v.z / halfTan * 0.5 + 0.5;
    vec2 out2 = max(max(-uv, uv - 1.0), 0.0);
    onFrame = 1.0 - smoothstep(0.0, 0.04, max(out2.x, out2.y));
  }
  if (w.a < 0.001 && onFrame > 0.999 && length((uv - vUv) / texel) < 0.25) discard;
  vec3 c = texture2D(map, clamp(uv, texel * 0.5, 1.0 - texel * 0.5)).rgb;
  // bent off the frame or round behind the camera: read the sky drawn all round the camera instead
  // The cube is coarse, so each star in it covers far more sky than it should and, bent and spread out, they
  // crowded the gap round the shadow; only the brighter few are kept, and dimmed
  vec3 base = vec3(0.008, 0.012, 0.031);
  vec3 around = base;
  if (hasSky > 0.5) {
    vec3 c = textureCube(sky, toWorld * v).rgb;
    around = base + max(c - 0.22, 0.0) * 0.5;
  }
  c = mix(around, c, onFrame);
  gl_FragColor = vec4(c * (1.0 - clamp(w.a, 0.0, 1.0)), 1.0);
}
`;

/**
 * Bends the finished frame around a black hole: everything already drawn is read back and drawn again where
 * light passing the hole would show it, so stars behind it smear into arcs, show twice, or ring it. Light bent
 * round from off screen or from behind the camera is read from a cube drawn all round the camera.
 */
export class LensPass {
  private tex = new FramebufferTexture(1, 1);
  private readonly warp = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly warpMat: ShaderMaterial;
  private readonly applyMat: ShaderMaterial;
  private readonly warpScene = new Scene();
  private readonly applyScene = new Scene();
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // what is all round the camera, for light bent off the frame or from behind the camera; redrawn every so
  // often, as it is far off and changes slowly
  private readonly skyTarget = new WebGLCubeRenderTarget(256);
  private readonly skyCam = new CubeCamera(1e-9, 1e9, this.skyTarget);
  private skyAge = Number.POSITIVE_INFINITY;

  constructor() {
    const vert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    this.warp.texture.minFilter = NearestFilter;
    this.warp.texture.magFilter = NearestFilter;
    this.warpMat = new ShaderMaterial({
      uniforms: {
        center: { value: new Vector3() },
        rs: { value: 1 },
        halfTan: { value: new Vector2() },
        texel: { value: new Vector2() },
      },
      vertexShader: vert,
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
    });
    this.applyMat = new ShaderMaterial({
      uniforms: {
        map: { value: this.tex },
        warp: { value: this.warp.texture },
        warpSize: { value: new Vector2(1, 1) },
        halfTan: { value: new Vector2() },
        texel: { value: new Vector2() },
        sky: { value: this.skyTarget.texture },
        hasSky: { value: 0 },
        toWorld: { value: new Matrix3() },
      },
      vertexShader: vert,
      fragmentShader: apply,
      depthTest: false,
      depthWrite: false,
    });
    this.warpScene.add(new Mesh(new PlaneGeometry(2, 2), this.warpMat));
    this.applyScene.add(new Mesh(new PlaneGeometry(2, 2), this.applyMat));
  }

  /** Draws `scene` all round `camera`, every 20th call or when `now` is set. */
  updateSky(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, now = false) {
    if (!now && ++this.skyAge < 20) {
      return;
    }
    this.skyAge = 0;
    camera.getWorldPosition(this.skyCam.position);
    this.skyCam.updateMatrixWorld();
    const auto = renderer.autoClear;
    renderer.autoClear = true;
    this.skyCam.update(renderer, scene);
    renderer.autoClear = auto;
    this.applyMat.uniforms.hasSky.value = 1;
  }

  /** `center` is the hole in view space, in the same units as `rs`. */
  render(renderer: WebGLRenderer, camera: PerspectiveCamera, center: Vector3, rs: number) {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.floor(size.x));
    const h = Math.max(1, Math.floor(size.y));
    if (this.tex.image.width !== w || this.tex.image.height !== h) {
      this.tex.dispose();
      this.tex = new FramebufferTexture(w, h);
      this.tex.minFilter = LinearFilter;
      this.tex.magFilter = LinearFilter;
      this.applyMat.uniforms.map.value = this.tex;
    }
    const ww = Math.max(1, Math.ceil(w / 2));
    const wh = Math.max(1, Math.ceil(h / 2));
    if (this.warp.width !== ww || this.warp.height !== wh) {
      this.warp.setSize(ww, wh);
    }
    renderer.copyFramebufferToTexture(this.tex);
    const u = this.warpMat.uniforms;
    u.center.value.copy(center);
    u.rs.value = rs;
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
    u.halfTan.value.set(tan * camera.aspect, tan);
    u.texel.value.set(1 / w, 1 / h);
    renderer.setRenderTarget(this.warp);
    renderer.render(this.warpScene, this.cam);
    renderer.setRenderTarget(null);
    this.applyMat.uniforms.warpSize.value.set(ww, wh);
    this.applyMat.uniforms.halfTan.value.copy(u.halfTan.value);
    this.applyMat.uniforms.toWorld.value.setFromMatrix4(camera.matrixWorld);
    this.applyMat.uniforms.texel.value.set(1 / w, 1 / h);
    renderer.render(this.applyScene, this.cam);
  }
}
