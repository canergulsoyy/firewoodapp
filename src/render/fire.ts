import {
  AdditiveBlending, BufferAttribute, Color, CustomBlending, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Mesh,
  MeshLambertMaterial, Object3D, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, Scene, ShaderMaterial, Vector3, type BufferGeometry, type Texture,
  type WebGLRenderer,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, rng } from '../core/rng';
import { makeTree, type Tree } from '../core/tree';
import { wholeLog } from '../core/polygon';
import type { TreeAtlas } from './textures';
import { FlameSim, TILES } from './flameSim';
import { woodGeometry } from './woodGeometry';
import { woodMaterial } from './woodMaterial';

/** Kurum ışıması: kırmızı önce doyar, mavi en son. Film gibi yumuşak taşar, sert kırpılmaz. */
const GLOW = /* glsl */ `
vec3 soot(float I, float T){ return 1.0 - exp(-I * mix(vec3(1.0, 0.1, 0.006), vec3(1.0, 0.27, 0.03), T)); }
`;

/** Pütürlü taş; kor parçaları da aynı örgüyü kullanır. */
function rock(detail: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4), p = m.attributes.position, v = new Vector3(), r = rng(41);
  // Rastgele düzlemlerle yontulur: doğal kırık yüzler
  const planes = Array.from({ length: 11 }, () => ({ n: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), d: 0.66 + r() * 0.22 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of planes) {
      const over = v.dot(n) - d;
      if (over > 0) v.addScaledVector(n, -over * 0.86);
    }
    const bump = Math.sin(v.x * 9 + v.y * 5) * Math.sin(v.y * 11 - v.z * 4) * Math.sin(v.z * 8 + v.x * 6);
    v.multiplyScalar(1 + bump * 0.035);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  m.computeVertexNormals();
  return m;
}

/** Ateş: közler hiç sönmez, odun atınca harlanır. */
export class Fire {
  readonly light = new PointLight('#ff8436', 1, 9, 1.6);
  heat = 0.75;
  /** Ateşin altına inmediği ısı. */
  keep = 0.12;
  private shown = 0.75;
  private burst = 0;
  private sim: FlameSim;
  private flames: ShaderMaterial;
  private halo: ShaderMaterial;
  private sparks: ShaderMaterial;
  private coal: ReturnType<typeof woodMaterial>;
  private bed = { uNoise: { value: null as Texture | null }, uTime: { value: 0 }, uHeat: { value: 1 } };
  private board = new Group();

  constructor(renderer: WebGLRenderer, scene: Scene, at: Vector3, noise: Texture, atlas: TreeAtlas) {
    const root = new Group();
    root.position.copy(at);
    scene.add(root);
    this.bed.uNoise.value = noise;
    this.sim = new FlameSim(renderer, noise);
    this.sim.warm(2.5);

    this.addStones(root);
    this.addCoals(root);
    this.coal = woodMaterial(noise, atlas, 1);
    this.addLogs(root);

    this.flames = new ShaderMaterial({
      transparent: true, depthWrite: false,
      // Önceden çarpılmış renk: alev ışık ekler, duman arkasını örter.
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { uGas: { value: null }, uNoise: { value: noise }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 v; varying float k;
        void main(){ v = uv; k = step(0.01, position.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: GLOW + /* glsl */ `
        varying vec2 v; varying float k; uniform sampler2D uGas, uNoise; uniform float uTime;
        const vec2 N = vec2(${128 * TILES}.0, 192.0);
        // Kübik büyütme: simülasyonun ızgarası görünmez
        vec2 soft(vec2 q){
          vec2 s = q * N - 0.5, i = floor(s), f = s - i, f2 = f * f, f3 = f2 * f;
          vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
          vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 0.5 + w1 / g0) / N, b = (i + 1.5 + w3 / g1) / N;
          return (texture2D(uGas, a).rg * g0.x + texture2D(uGas, vec2(b.x, a.y)).rg * g1.x) * g0.y
               + (texture2D(uGas, vec2(a.x, b.y)).rg * g0.x + texture2D(uGas, b).rg * g1.x) * g1.y;
        }
        void main(){
          vec2 n = texture2D(uNoise, vec2(v.x * 1.5 + k * 0.4, v.y * 1.0 - uTime * 0.85)).ra - 0.5;
          vec2 q = clamp(v + n * vec2(0.022, 0.02) * smoothstep(0.08, 0.45, v.y), 0.004, 0.996);
          vec2 g = soft(vec2((q.x + k) / ${TILES}.0, q.y));
          float side = smoothstep(0.0, 0.12, v.x) * smoothstep(1.0, 0.88, v.x) * smoothstep(1.0, 0.8, v.y);
          float foot = smoothstep(0.005, 0.07, v.y + n.x * 0.05);
          float T = g.x * side * foot;
          // Işık kurum perdelerinden gelir: sıcaklığın hızla değiştiği yerler parlar
          vec2 e = vec2(1.6 / N.x, 1.6 / N.y), at = vec2((q.x + k) / ${TILES}.0, q.y);
          float sheet = length(vec2(texture2D(uGas, at + vec2(e.x, 0.0)).r - texture2D(uGas, at - vec2(e.x, 0.0)).r,
                                    texture2D(uGas, at + vec2(0.0, e.y)).r - texture2D(uGas, at - vec2(0.0, e.y)).r));
          float I = T * T * (3.6 + 17.0 * sheet) * (0.75 + 1.1 * (n.y + 0.5) * (n.x + 0.5)) * mix(1.25, 0.6 * smoothstep(0.1, 0.38, v.y), k);
          I = max(0.0, I - 0.035);
          vec3 c = soot(I, clamp(T * 1.25, 0.0, 1.0));
          // Dipte kurumsuz gaz mavi yanar
          c += vec3(0.0, 0.003, 0.012) * smoothstep(0.16, 0.05, v.y) * smoothstep(0.02, 0.3, T) * (1.0 - smoothstep(0.3, 0.8, T));
          float smoke = (1.0 - exp(-g.y * 0.5)) * 0.4 * side * (1.0 - k);
          float a = max(c.r * 0.45 + c.g * 0.5, smoke);
          c += vec3(0.055, 0.04, 0.034) * smoke;
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    });
    for (let i = 0; i < TILES; i++) {
      const g = new PlaneGeometry(0.9, 1.35).translate(i * 0.03, 0.66, i * 0.12 - 0.02);
      const m = new Mesh(g, this.flames);
      m.renderOrder = 3 + i;
      this.board.add(m);
    }

    // Nemli gece havasında saçılan ışık
    this.halo = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      uniforms: { uPower: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 v; uniform float uPower;
        void main(){
          float d = length(v), f = exp(-d * 3.4) * smoothstep(1.0, 0.45, d);
          float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
          gl_FragColor = vec4(vec3(1.0, 0.36, 0.09) * f * uPower + grain / 255.0 * step(0.002, f), 1.0);
        }`,
    });
    const air = new Mesh(new PlaneGeometry(3.6, 3.6).translate(0, 0.42, 0), this.halo);
    air.renderOrder = 6;
    this.board.add(air);
    root.add(this.board);

    this.sparks = this.addSparks(root);

    this.light.position.set(0, 0.48, 0);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(512, 512);
    this.light.shadow.camera.near = 0.2;
    this.light.shadow.camera.far = 7;
    this.light.shadow.normalBias = 0.02;
    this.light.shadow.radius = 4;
    this.light.shadow.autoUpdate = false;
    root.add(this.light);
  }

  private addStones(root: Group) {
    const r = rng(3), n = 14, o = new Object3D();
    const m = new MeshLambertMaterial();
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.bed);
      s.vertexShader = 'varying vec3 vP; varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vP = position + instanceMatrix[3].xyz * 7.0; vL = (instanceMatrix * vec4(position, 1.0)).xyz;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vL; uniform sampler2D uNoise; vec3 tilt;')
        .replace('#include <color_fragment>', /* glsl */ `
          #include <color_fragment>
          vec4 a = texture2D(uNoise, vP.xy * 0.45 + vP.z * 0.31), b = texture2D(uNoise, vP.zy * 1.3 + vP.x * 0.5);
          diffuseColor.rgb *= 0.35 + 0.8 * a.r + 0.7 * b.a * b.r;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.085, 0.07), smoothstep(0.62, 0.75, b.a) * 0.35);
          // İç yüz isli
          diffuseColor.rgb *= mix(0.16, 1.0, smoothstep(0.3, 0.4, length(vL.xz) + (a.r - 0.5) * 0.12));
          // Pütür dokudan okunur; türevle hesaplanan yakın planda kareleniyor
          tilt = (a.rar - 0.5) * 1.1 + (vec3(b.r, b.a, texture2D(uNoise, vP.xz * 1.9).r) - 0.5) * 1.3;`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + tilt);');
    };
    const stones = new InstancedMesh(rock(5), m, n);
    for (let i = 0; i < n; i++) {
      const a = ((i + (r() - 0.5) * 0.4) / n) * 6.283, w = 0.066 + r() * 0.03;
      o.position.set(Math.cos(a) * (0.35 + r() * 0.03), w * 0.35, Math.sin(a) * (0.35 + r() * 0.03));
      o.rotation.set(r() * 6, r() * 6, r() * 6);
      o.scale.set(w * 1.15, w * (0.8 + r() * 0.3), w);
      o.updateMatrix();
      stones.setMatrixAt(i, o.matrix);
      const g = 0.05 + r() * 0.04;
      stones.setColorAt(i, new Color(g * 1.05, g * (0.95 + r() * 0.05), g * 0.9));
    }
    stones.receiveShadow = true;
    root.add(stones);
  }

  /** Kor yatağı: aralarından ışık sızan kömür parçaları, üstleri küllü. */
  private addCoals(root: Group) {
    const r = rng(8), n = 170, o = new Object3D();
    // Ton eşleme parlak turuncuyu pembeye çeker; kor kendi ışıma eğrisini kullanır
    const m = new MeshLambertMaterial({ toneMapped: false });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.bed);
      s.vertexShader = 'varying vec3 vP; varying vec3 vL; varying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vP = position + instanceMatrix[3].xyz * 31.0; vL = (instanceMatrix * vec4(position, 1.0)).xyz;
        vUp = normalize(mat3(instanceMatrix) * normal).y;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vL; varying float vUp; uniform sampler2D uNoise; uniform float uTime, uHeat;' + GLOW)
        .replace('#include <color_fragment>', /* glsl */ `
          vec4 a = texture2D(uNoise, vP.xy * 0.33 + vP.z * 0.21), b = texture2D(uNoise, vL.xz * 1.7 + vec2(uTime * 0.03, -uTime * 0.021));
          float ash = smoothstep(0.25, 0.8, vUp) * smoothstep(0.42, 0.62, a.r);
          diffuseColor.rgb = mix(vec3(0.002), vec3(0.012, 0.0105, 0.009), ash);`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          // Esinti geçtikçe kor soluk alır
          float breath = smoothstep(0.3, 0.68, b.r) * (0.75 + 0.25 * sin(uTime * 1.3 + a.a * 9.0));
          float hot = (1.0 - ash * 0.85) * mix(1.0, 0.5, smoothstep(-0.3, 0.8, vUp)) * smoothstep(0.3, 0.12, length(vL.xz)) * (0.4 + breath);
          totalEmissiveRadiance += soot(hot * hot * hot * (1.6 + 1.2 * uHeat) * (0.5 + a.r), clamp(hot * 0.8, 0.0, 1.0));`);
    };
    const coals = new InstancedMesh(rock(1), m, n);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 0.29, w = 0.014 + r() * 0.02;
      o.position.set(Math.cos(a) * d, 0.012 + (1 - d / 0.29) * 0.05 * r(), Math.sin(a) * d);
      o.rotation.set(r() * 6, r() * 6, r() * 6);
      o.scale.set(w * (1 + r() * 0.6), w * 0.8, w);
      o.updateMatrix();
      coals.setMatrixAt(i, o.matrix);
    }
    root.add(coals);
  }

  /** Çatılmış, kömürleşen dallar. */
  private addLogs(root: Group) {
    const r = rng(12), up = new Vector3(0, 1, 0);
    const branch = (radius: number, length: number): BufferGeometry => {
      const t: Tree = { ...makeTree(55), species: 1, radius, height: length, knot: null };
      const g = woodGeometry(wholeLog(t, 18), 0, { rows: 1, step: 1 }, length), p = g.attributes.position;
      // Yanan uç incelir
      for (let i = 0; i < p.count; i++) {
        const k = 1.1 - 0.75 * (p.getY(i) / length + 0.5);
        p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
      }
      return g;
    };
    const put = (from: Vector3, to: Vector3, radius: number) => {
      const dir = to.clone().sub(from), m = new Mesh(branch(radius, dir.length()), this.coal);
      m.position.copy(from).add(to).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(up, dir.normalize());
      m.rotateY(r() * 6);
      root.add(m);
    };
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283 + 0.35 + r() * 0.35, lean = 0.05 + r() * 0.07;
      put(new Vector3(Math.cos(a) * 0.25, 0.015, Math.sin(a) * 0.25), new Vector3(-Math.cos(a) * lean, 0.2 + r() * 0.13, -Math.sin(a) * lean), 0.017 + r() * 0.013);
    }
    put(new Vector3(-0.24, 0.045, 0.1), new Vector3(0.2, 0.06, 0.16), 0.032);
    put(new Vector3(-0.1, 0.05, -0.2), new Vector3(0.22, 0.055, -0.1), 0.029);
  }

  /** Kıvılcımlar: her turda yeni yol, hıza göre uzayan iz. */
  private addSparks(root: Group): ShaderMaterial {
    const n = 110, r = rng(6), g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from({ length: n * 3 }, r), 3));
    g.instanceCount = n;
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
      uniforms: { uTime: { value: 0 }, uHeat: { value: 1 }, uBurst: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec3 seed; uniform float uTime, uHeat, uBurst; varying float glow; varying vec2 v;
        vec3 hash(vec3 p){ p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.xxy + p.yzz) * p.zyx); }
        vec3 path(float t, vec3 h){
          float a = h.x * 6.283, turn = (2.0 + 5.0 * h.y) * t + h.z * 6.283;
          float y = 0.1 + (0.5 + 1.5 * h.y * h.y) * (1.0 - exp(-2.4 * t)) / 0.91;
          float out1 = 0.04 + 0.11 * h.z + 0.26 * t * t * h.x;
          return vec3(cos(a) * out1 + 0.075 * t * sin(turn * 1.7), y, sin(a) * out1 + 0.075 * t * cos(turn * 1.3));
        }
        void main(){
          float life = 0.9 + 1.9 * seed.x, c = uTime / life + seed.y * 7.0, t = fract(c);
          vec3 h = hash(seed + floor(c) * 0.0137);
          float on = step(h.z * 0.6 + h.x * 0.4, 0.2 + 0.34 * uHeat + 0.5 * uBurst);
          vec4 a = modelViewMatrix * vec4(path(t, h), 1.0), b = modelViewMatrix * vec4(path(max(0.0, t - 0.013 / life), h), 1.0);
          vec2 d = a.xy - b.xy; float l = length(d);
          d = l > 1e-5 ? d / l : vec2(0.0, 1.0);
          float w = max(0.0009 + 0.0011 * h.y, -a.z * 0.0007);
          vec4 p = mix(b, a, position.x);
          p.xy += d * w * (position.x * 2.0 - 1.0) + vec2(-d.y, d.x) * position.y * w;
          v = vec2(position.x * 2.0 - 1.0, position.y);
          glow = on * pow(1.0 - t, 1.5) * smoothstep(0.0, 0.04, t) * (0.65 + 0.35 * sin(uTime * 31.0 * (0.5 + h.y) + h.x * 40.0));
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: GLOW + /* glsl */ `
        varying float glow; varying vec2 v;
        void main(){ gl_FragColor = vec4(soot(glow * 7.0 * smoothstep(1.0, 0.1, abs(v.y)) * smoothstep(1.0, 0.5, abs(v.x)), glow), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    root.add(mesh);
    return m;
  }

  feed() {
    this.heat = clamp(this.heat + 0.3, 0, 1);
    this.burst = 1;
  }

  update(dt: number, time: number, camera: Vector3, night: number) {
    this.heat = Math.max(this.keep, this.heat - dt / 210);
    this.burst = Math.max(0, this.burst - dt * 0.8);
    this.shown += (Math.min(1.2, this.heat + this.burst * 0.35) - this.shown) * Math.min(1, dt * 3);
    const w = (f: number, p: number) => Math.sin(time * f + p + 1.7 * Math.sin(time * f * 0.37 + p));
    const flick = 0.9 + 0.07 * w(7.1, 0) + 0.05 * w(13.3, 2) + 0.06 * w(2.9, 4);
    this.light.intensity = (2 + 7.5 * this.shown) * flick * (0.3 + 0.7 * night);
    this.light.position.set(0.022 * w(5.3, 1), 0.42 + 0.03 * w(6.7, 3), 0.022 * w(4.7, 5));
    this.halo.uniforms.uPower.value = 0.17 * this.shown * flick * night;

    this.sim.heat = this.shown;
    this.sim.update(dt);
    this.flames.uniforms.uGas.value = this.sim.texture;
    this.flames.uniforms.uTime.value = this.sparks.uniforms.uTime.value = this.coal.wood.uTime.value = this.bed.uTime.value = time;
    this.sparks.uniforms.uHeat.value = this.bed.uHeat.value = this.shown;
    this.sparks.uniforms.uBurst.value = this.burst;
    const p = this.board.parent!.position;
    this.board.rotation.y = Math.atan2(camera.x - p.x, camera.z - p.z);
  }
}
