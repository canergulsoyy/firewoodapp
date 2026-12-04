import {
  BufferAttribute, BufferGeometry, Camera, ClampToEdgeWrapping, HalfFloatType, LinearFilter, Mesh, NoBlending, RGBAFormat, Scene, ShaderMaterial, Vector2,
  WebGLRenderTarget, type IUniform, type Texture, type WebGLRenderer,
} from 'three';

/** Yan yana iki bağımsız alev; biri odunların önünde, biri arkasında gösterilir. */
export const TILES = 2;
const W = 128 * TILES, H = 192;
const STEP = 1 / 60;
const JACOBI = 14;

const HEAD = /* glsl */ `
varying vec2 v;
uniform vec2 px;
uniform float dt;
`;

/** Hız: kendi kendini taşır, sıcak gaz yükselir, girdaplar diri tutulur. Birim: hücre/saniye. */
const VELOCITY = HEAD + /* glsl */ `
uniform sampler2D uVel, uGas, uCurl, uNoise; uniform float uTime;
void main(){
  vec2 u = texture2D(uVel, v - dt * px * texture2D(uVel, v).xy).xy * (1.0 - 1.1 * dt);
  float T = texture2D(uGas, v).r;
  // Ateş nefes alır: yükseliş bölge bölge, saniyede birkaç kez değişir
  float lift = texture2D(uNoise, vec2(v.x * 1.3, v.y * 0.45 - uTime * 0.8)).r;
  u.y += dt * T * mix(150.0, 1400.0, lift);
  float l = abs(texture2D(uCurl, v - vec2(px.x, 0.0)).r), r = abs(texture2D(uCurl, v + vec2(px.x, 0.0)).r);
  float b = abs(texture2D(uCurl, v - vec2(0.0, px.y)).r), t = abs(texture2D(uCurl, v + vec2(0.0, px.y)).r);
  vec2 n = vec2(r - l, t - b);
  n /= length(n) + 0.5;
  u += dt * 7.0 * vec2(n.y, -n.x) * texture2D(uCurl, v).r;
  // Orman esintisi: geniş ve yavaş
  float gust = texture2D(uNoise, vec2(uTime * 0.021, v.y * 0.12 + uTime * 0.013)).r - 0.5;
  float puff = texture2D(uNoise, vec2(v.x * 0.5 + uTime * 0.07, v.y * 0.6 - uTime * 0.31)).a - 0.5;
  u.x += dt * (gust * 90.0 + puff * 780.0 * smoothstep(0.04, 0.3, v.y));
  // Çevreden çekilen hava alevi ortada toplar
  u += dt * 1500.0 * T * (texture2D(uNoise, vec2(v.x * 3.1 + uTime * 0.05, v.y * 2.1 - uTime * 1.15)).ra - 0.5);
  u.x -= dt * 1250.0 * T * (fract(v.x * 2.0) - 0.5);
  gl_FragColor = vec4(clamp(u, -700.0, 700.0), 0.0, 1.0);
}`;

const CURL = HEAD + /* glsl */ `
uniform sampler2D uVel;
void main(){
  float c = texture2D(uVel, v + vec2(px.x, 0.0)).y - texture2D(uVel, v - vec2(px.x, 0.0)).y
          - texture2D(uVel, v + vec2(0.0, px.y)).x + texture2D(uVel, v - vec2(0.0, px.y)).x;
  gl_FragColor = vec4(0.5 * c, 0.0, 0.0, 1.0);
}`;

/** Yanan gaz genleşir; alevi dolgun gösteren budur. */
const DIVERGENCE = HEAD + /* glsl */ `
uniform sampler2D uVel, uGas;
void main(){
  float d = texture2D(uVel, v + vec2(px.x, 0.0)).x - texture2D(uVel, v - vec2(px.x, 0.0)).x
          + texture2D(uVel, v + vec2(0.0, px.y)).y - texture2D(uVel, v - vec2(0.0, px.y)).y;
  float T = texture2D(uGas, v).r;
  gl_FragColor = vec4(0.5 * d - 0.7 * T * smoothstep(0.22, 0.02, v.y), 0.0, 0.0, 1.0);
}`;

/** Yanlar ve üst açık hava (basınç 0), alt zemin. */
const PRESSURE = HEAD + /* glsl */ `
uniform sampler2D uP, uDiv;
float at(vec2 q){ return texture2D(uP, q).r * step(0.0, q.x) * step(q.x, 1.0) * step(q.y, 1.0); }
void main(){
  float s = at(v + vec2(px.x, 0.0)) + at(v - vec2(px.x, 0.0)) + at(v + vec2(0.0, px.y)) + at(v - vec2(0.0, px.y));
  gl_FragColor = vec4((s - texture2D(uDiv, v).r) * 0.25, 0.0, 0.0, 1.0);
}`;

const PROJECT = HEAD + /* glsl */ `
uniform sampler2D uVel, uP;
void main(){
  vec2 g = vec2(texture2D(uP, v + vec2(px.x, 0.0)).r - texture2D(uP, v - vec2(px.x, 0.0)).r,
                texture2D(uP, v + vec2(0.0, px.y)).r - texture2D(uP, v - vec2(0.0, px.y)).r);
  vec2 u = texture2D(uVel, v).xy - 0.5 * g;
  if (v.y < px.y) u.y = max(u.y, 0.0);
  gl_FragColor = vec4(u, 0.0, 1.0);
}`;

/** Gaz. R: sıcaklık, G: duman. Keskin taşıma (Catmull-Rom) alev kenarını bulanmaktan korur. */
const GAS = HEAD + /* glsl */ `
uniform sampler2D uVel, uGas, uNoise; uniform float uTime, uHeat;
vec2 sharp(vec2 q){
  vec2 s = q / px - 0.5, i = floor(s), f = s - i;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w = w1 + w2, a = (i - 0.5) * px, b = (i + 0.5 + w2 / w) * px, c = (i + 2.5) * px;
  vec2 r = texture2D(uGas, vec2(b.x, a.y)).rg * w.x * w0.y + texture2D(uGas, vec2(a.x, b.y)).rg * w0.x * w.y
         + texture2D(uGas, b).rg * w.x * w.y + texture2D(uGas, vec2(c.x, b.y)).rg * w3.x * w.y + texture2D(uGas, vec2(b.x, c.y)).rg * w.x * w3.y;
  r /= w.x * w0.y + w0.x * w.y + w.x * w.y + w3.x * w.y + w.x * w3.y;
  // Aşımı komşu hücrelerle sınırla
  vec2 m = (i + 0.5) * px, n = px;
  vec2 k0 = texture2D(uGas, m).rg, k1 = texture2D(uGas, m + vec2(n.x, 0.0)).rg, k2 = texture2D(uGas, m + vec2(0.0, n.y)).rg, k3 = texture2D(uGas, m + n).rg;
  return clamp(r, min(min(k0, k1), min(k2, k3)), max(max(k0, k1), max(k2, k3)));
}
void main(){
  vec2 s = sharp(v - dt * px * texture2D(uVel, v).xy);
  float T = s.r, smoke = s.g;
  // Soğuma neredeyse sabit hızla: alev ucu solmaz, kopar
  float cool = dt * (1.25 + 0.9 * T * T) * mix(1.9, 1.0, clamp(uHeat, 0.0, 1.0)) * (1.0 + 2.5 * smoothstep(0.3, 0.8, v.y));
  smoke = smoke * (1.0 - 0.55 * dt) + dt * 0.5 * smoothstep(0.0, 0.08, T) * smoothstep(0.3, 0.1, T);
  T = max(0.0, T - cool);
  // Odunlardan çıkan gaz: yerinde duran ama kabarıp sönen dillerden
  float lane = v.x * 2.0, x = (fract(lane) - 0.5) * 2.0;
  float width = 0.17 + 0.25 * uHeat;
  float n = texture2D(uNoise, vec2(lane * 1.1 + uTime * 0.05, uTime * 0.19 + floor(lane) * 0.37)).r * 0.65 + texture2D(uNoise, vec2(lane * 2.6 - uTime * 0.09, uTime * 0.5 + floor(lane) * 0.61)).a * 0.35;
  float src = smoothstep(width, width * 0.35, abs(x)) * (0.2 + 0.9 * smoothstep(0.43, 0.62, n + 0.05 * uHeat)) * smoothstep(0.075, 0.02, abs(v.y - 0.05));
  T = mix(T, max(T, (0.68 + 0.32 * uHeat) * (1.0 - 0.6 * smoothstep(0.1, 1.0, abs(x) / width))), min(1.0, src * dt * 15.0));
  float edge = smoothstep(1.0, 0.86, abs(x)) * smoothstep(1.0, 0.88, v.y);
  gl_FragColor = vec4(T * mix(1.0, edge, 0.2), smoke * mix(1.0, edge, 0.1), 0.0, 1.0);
}`;

const target = () => new WebGLRenderTarget(W, H, {
  type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter,
  wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false, generateMipmaps: false,
});
type Pair = [WebGLRenderTarget, WebGLRenderTarget];

/** Alevin iki boyutlu akışkan çözümü. Her adım ekran kartında yaklaşık yirmi küçük geçiştir. */
export class FlameSim {
  heat = 0.75;
  private time = 0;
  private acc = 0;
  private vel: Pair = [target(), target()];
  private gas: Pair = [target(), target()];
  private p: Pair = [target(), target()];
  private curl = target();
  private div = target();
  private scene = new Scene();
  private camera = new Camera();
  private quad: Mesh<BufferGeometry, ShaderMaterial>;
  private m: Record<'velocity' | 'curl' | 'divergence' | 'pressure' | 'project' | 'gas', ShaderMaterial>;

  constructor(private renderer: WebGLRenderer, noise: Texture) {
    const make = (fragmentShader: string, extra: string[]) => {
      const uniforms: Record<string, IUniform> = { px: { value: new Vector2(1 / W, 1 / H) }, dt: { value: STEP }, uNoise: { value: noise } };
      for (const k of extra) uniforms[k] = { value: null };
      return new ShaderMaterial({
        uniforms, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending,
        vertexShader: 'varying vec2 v; void main(){ v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      });
    };
    this.m = {
      velocity: make(VELOCITY, ['uVel', 'uGas', 'uCurl', 'uTime']),
      curl: make(CURL, ['uVel']),
      divergence: make(DIVERGENCE, ['uVel', 'uGas']),
      pressure: make(PRESSURE, ['uP', 'uDiv']),
      project: make(PROJECT, ['uVel', 'uP']),
      gas: make(GAS, ['uVel', 'uGas', 'uTime', 'uHeat']),
    };
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(g, this.m.curl);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.scene.matrixWorldAutoUpdate = false;
  }

  get texture() { return this.gas[0].texture; }

  /** Perde arkasında alevi yakar; açılışta boş ocak görünmez. */
  warm(seconds: number) { for (let t = 0; t < seconds; t += STEP) this.step(); }

  update(dt: number) {
    this.acc = Math.min(this.acc + dt, STEP * 2.5);
    if (this.acc < STEP * 0.9) return;
    const old = this.renderer.getRenderTarget();
    while (this.acc >= STEP * 0.9) { this.acc -= STEP; this.step(false); }
    this.renderer.setRenderTarget(old);
  }

  private step(restore = true) {
    const { m } = this, old = restore ? this.renderer.getRenderTarget() : null;
    this.time += STEP;
    this.draw(m.curl, this.curl, { uVel: this.vel[0] });
    m.velocity.uniforms.uTime.value = m.gas.uniforms.uTime.value = this.time;
    m.gas.uniforms.uHeat.value = this.heat;
    this.draw(m.velocity, this.vel[1], { uVel: this.vel[0], uGas: this.gas[0], uCurl: this.curl });
    this.vel.reverse();
    this.draw(m.divergence, this.div, { uVel: this.vel[0], uGas: this.gas[0] });
    for (let i = 0; i < JACOBI; i++) {
      this.draw(m.pressure, this.p[1], { uP: this.p[0], uDiv: this.div });
      this.p.reverse();
    }
    this.draw(m.project, this.vel[1], { uVel: this.vel[0], uP: this.p[0] });
    this.vel.reverse();
    this.draw(m.gas, this.gas[1], { uVel: this.vel[0], uGas: this.gas[0] });
    this.gas.reverse();
    if (restore) this.renderer.setRenderTarget(old);
  }

  private draw(material: ShaderMaterial, to: WebGLRenderTarget, inputs: Record<string, WebGLRenderTarget>) {
    for (const k in inputs) material.uniforms[k].value = inputs[k].texture;
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }
}
