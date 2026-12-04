import {
  BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, DirectionalLight, DoubleSide, Fog, HemisphereLight, InstancedMesh, Matrix4, Mesh,
  MeshLambertMaterial, Object3D, Quaternion, Scene, ShaderMaterial, SphereGeometry, Vector3, type Material, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, rng, smoothstep } from '../core/rng';
import { makeTree, type Tree } from '../core/tree';
import { wholeLog } from '../core/polygon';
import { soilTexture, type TreeAtlas } from './textures';
import { woodGeometry } from './woodGeometry';

export const STUMP = { radius: 0.26, height: 0.42 };
export const FIRE = new Vector3(1.22, 0, -0.62);
export const RACK = { x: -0.3, y: 0.07, z: -1.45, width: 1.6, height: 0.78 };

interface Phase {
  at: number; sun: string; power: number; elev: number; az: number;
  sky: string; soil: string; fill: number; horizon: string; top: string; near: number; stars: number;
}
const GOLD = { sun: '#ffd29a', power: 4.2, elev: 27, az: 152, sky: '#b4c4cf', soil: '#6b5438', fill: 1.5, horizon: '#d9bd94', top: '#86a5b8', near: 4, stars: 0 };
const PHASES: Phase[] = [
  { at: 0, ...GOLD },
  { at: 0.3, sun: '#ffab78', power: 2.9, elev: 13, az: 162, sky: '#98a2c8', soil: '#443c3a', fill: 1.5, horizon: '#b98a7c', top: '#3c4a78', near: 3.5, stars: 0.1 },
  { at: 0.5, sun: '#8fa8ee', power: 0.9, elev: 38, az: 150, sky: '#4a5c8e', soil: '#23242f', fill: 1.5, horizon: '#26345a', top: '#0a1023', near: 3, stars: 1 },
  { at: 0.75, sun: '#9db4f5', power: 1.0, elev: 46, az: 120, sky: '#465888', soil: '#22232d', fill: 1.5, horizon: '#1f2c4c', top: '#080d1d', near: 3, stars: 1 },
  { at: 0.9, sun: '#ffc3a0', power: 2.2, elev: 15, az: 136, sky: '#a0adc9', soil: '#4c423c', fill: 1.1, horizon: '#c4aaa6', top: '#6782aa', near: 3, stars: 0 },
  { at: 1, ...GOLD },
];

const prop = (seed: number, species: number, radius: number, height: number): Tree =>
  ({ ...makeTree(seed), species, radius, height, knot: null });

export class Environment {
  readonly sun = new DirectionalLight('#fff', 1);
  private hemi = new HemisphereLight('#fff', '#000', 1);
  private fog = new Fog('#000', 3, 17);
  private sky: ShaderMaterial;
  private ground = { uDust: { value: 0 }, uNoise: { value: null as Texture | null }, uSoil: { value: soilTexture() } };
  private wind = { uTime: { value: 0 } };
  /** 1 gece, 0 gündüz. */
  night = 0;

  constructor(scene: Scene, wood: Material, atlas: TreeAtlas, noise: Texture) {
    this.ground.uNoise.value = noise;
    scene.fog = this.fog;
    const s = this.sun.shadow;
    s.mapSize.set(2048, 2048);
    Object.assign(s.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 22 });
    s.normalBias = 0.012;
    s.bias = -0.0004;
    s.radius = 3;
    this.sun.castShadow = true;
    s.autoUpdate = false;
    scene.add(this.sun, this.sun.target, this.hemi);

    this.sky = new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new Color() }, horizon: { value: new Color() }, sun: { value: new Color() },
        dir: { value: new Vector3() }, stars: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 d;
        void main(){
          d = position;
          gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
          gl_Position.z = gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 d; uniform vec3 top, horizon, sun, dir; uniform float stars;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
        void main(){
          vec3 n = normalize(d);
          vec3 c = mix(horizon, top, smoothstep(0.06, 0.7, n.y));
          c += sun * pow(max(0.0, dot(n, dir)), 10.0) * 0.14 * smoothstep(0.0, 0.3, n.y);
          vec3 g = floor(n * 130.0);
          vec3 o = fract(n * 130.0) - 0.5;
          c += stars * step(0.993, h(g)) * smoothstep(0.4, 0.0, length(o)) * smoothstep(0.1, 0.5, n.y) * 0.8;
          gl_FragColor = vec4(c, 1.0);
          // Sis de ton eşlemesiz uygulanır; ufukta renkler böyle buluşur
          #include <colorspace_fragment>
        }`,
    });
    const dome = new Mesh(new SphereGeometry(1, 24, 12), this.sky);
    dome.frustumCulled = false;
    dome.renderOrder = 2; // en son: örtülen pikseller boyanmaz
    scene.add(dome);

    this.addGround(scene);
    this.addProps(scene, wood, atlas);
    this.addForest(scene, wood, atlas);
    this.addUndergrowth(scene);
  }

  private addGround(scene: Scene) {
    const m = new MeshLambertMaterial();
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.ground);
      s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uNoise, uSoil; uniform float uDust; vec4 soilA, soilB;')
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          vec2 tilt = (soilA.xy - 0.5) * 1.5 + (soilB.xy - 0.5) * 1.1;
          normal = normalize((viewMatrix * vec4(normalize(vec3(tilt.x, 1.0, tilt.y)), 0.0)).xyz);`)
        .replace('#include <color_fragment>', /* glsl */ `
          // Üç okuma: geniş lekeler, toprak, ince doku
          vec2 q = vW.xz;
          vec4 a = texture2D(uNoise, q * 0.23);
          soilA = texture2D(uSoil, q * 0.55);
          soilB = texture2D(uSoil, q.yx * 2.3 + 0.37);
          float lump = soilA.b, fine = soilB.b, spot = soilB.a;
          vec3 soil = mix(vec3(0.05, 0.033, 0.02), vec3(0.17, 0.112, 0.066), lump * 0.6 + fine * 0.5);
          vec3 moss = mix(vec3(0.04, 0.055, 0.016), vec3(0.13, 0.15, 0.042), fine);
          vec3 col = mix(soil, moss, smoothstep(0.42, 0.6, a.r + (soilA.a - 0.5) * 0.4) * smoothstep(0.7, 2.6, length(q)));
          col = mix(col, vec3(0.2, 0.105, 0.045) * (0.4 + fine), smoothstep(0.52, 0.64, spot) * smoothstep(0.35, 0.6, lump) * 0.75);
          col *= 0.55 + 0.9 * fine;
          // Talaş, yardıkça altlığın çevresinde birikir
          float dust = (1.0 - smoothstep(0.28, 0.45 + uDust * 0.75, length(q) + (lump - 0.5) * 0.5)) * uDust;
          col = mix(col, vec3(0.56, 0.38, 0.2) * (0.6 + 0.6 * fine), dust * smoothstep(0.3, 0.62, spot + dust * 0.22));
          // Ateşin çevresi isli
          col *= 0.35 + 0.65 * smoothstep(0.25, 0.75, distance(q, vec2(${FIRE.x.toFixed(2)}, ${FIRE.z.toFixed(2)})) + (lump - 0.5) * 0.3);
          diffuseColor.rgb = col;`);
    };
    const g = new Mesh(new CircleGeometry(24, 48).rotateX(-Math.PI / 2), m);
    g.receiveShadow = true;
    g.renderOrder = 1;
    scene.add(g);
  }

  private addProps(scene: Scene, wood: Material, atlas: TreeAtlas) {
    const add = (geo: BufferGeometry, place: (m: Mesh) => void) => {
      const m = new Mesh(geo, wood);
      m.castShadow = m.receiveShadow = true;
      place(m);
      scene.add(m);
    };
    const stump = prop(101, 1, STUMP.radius, STUMP.height);
    atlas.write(0, stump);
    add(woodGeometry(wholeLog(stump, 56), 0, { rows: 1, step: 1 }), (m) => m.position.set(0, STUMP.height / 2, 0));

    // İstif sehpası: iki taban kirişi, dört dikme
    const pole = prop(102, 0, 0.032, 1);
    atlas.write(1, pole);
    const rail = woodGeometry(wholeLog(pole, 10), 1, { rows: 1, step: 1 }, RACK.width + 0.3);
    const post = woodGeometry(wholeLog(pole, 10), 1, { rows: 1, step: 1 }, 0.98);
    for (const z of [-0.11, 0.11]) {
      add(rail, (m) => { m.rotation.z = Math.PI / 2; m.position.set(RACK.x, 0.035, RACK.z + z); });
      for (const s of [-1, 1]) {
        add(post, (m) => {
          m.position.set(RACK.x + s * (RACK.width / 2 + 0.045), 0.48, RACK.z + z);
          m.rotation.z = -s * 0.035;
        });
      }
    }
  }

  private addForest(scene: Scene, wood: Material, atlas: TreeAtlas) {
    const r = rng(5);
    const spots: [number, number][] = [];
    while (spots.length < 84) {
      const a = r() * Math.PI * 2, d = 4.2 + r() ** 0.8 * 13;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      // Güneşin altlığa geldiği yolu açık bırak
      const lit = [136, 145, 152, 160, 167].every((g) => {
        const c = Math.cos((g * Math.PI) / 180), s = Math.sin((g * Math.PI) / 180);
        return x * c + z * s < 0 || Math.abs(x * s - z * c) > 0.75;
      });
      if (lit && spots.every(([u, v]) => Math.hypot(u - x, v - z) > 1.15)) spots.push([x, z]);
    }
    const o = new Object3D();
    [0, 3].forEach((species, k) => {
      const t = prop(110 + k, species, 0.19, 9);
      atlas.write(2 + k, t);
      const mine = spots.filter((_, i) => (i % 4 === 0 ? 1 : 0) === k);
      const trunk = woodGeometry(wholeLog(t, 14), 2 + k, { rows: 1, step: 1 });
      const all = mine.map(([x, z]) => {
        const w = (k ? 0.5 : 0.75) + r() * 0.7;
        o.position.set(x, 4.4, z);
        o.scale.set(w, 1, w);
        o.rotation.set((r() - 0.5) * 0.06, r() * 6.28, (r() - 0.5) * 0.06);
        o.updateMatrix();
        return trunk.clone().applyMatrix4(o.matrix);
      });
      const mesh = new Mesh(mergeGeometries(all), wood);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
    });
  }

  private addUndergrowth(scene: Scene) {
    const r = rng(9);
    const free = (x: number, z: number) =>
      Math.hypot(x, z) > 0.62 && Math.hypot(x - FIRE.x, z - FIRE.z) > 0.5 && !(Math.abs(x - RACK.x) < 1 && Math.abs(z - RACK.z) < 0.3);
    const scatter = (n: number, min: number, max: number, bias: number, fn: (x: number, z: number) => Matrix4) => {
      const list: Matrix4[] = [];
      while (list.length < n) {
        const a = r() * 6.283, d = min + r() ** bias * (max - min);
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (free(x, z)) list.push(fn(x, z));
      }
      return list;
    };
    const q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), s = new Vector3();

    // Ot öbeği: altı kıvrık yaprak
    const pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * 6.283 + r(), h = 0.55 + r() * 0.45, lean = 0.3 + r() * 0.6, w = 0.045;
      const c = Math.cos(a), n = Math.sin(a), i0 = pos.length / 3;
      for (let k = 0; k <= 2; k++) {
        const t = k / 2, e = w * (1 - t * 0.95), x = 0.06 + lean * t * t;
        for (const side of [-1, 1]) {
          pos.push(c * x - n * e * side, h * t, n * x + c * e * side);
          nor.push(c * 0.4, 0.9, n * 0.4);
        }
      }
      for (let k = 0; k < 2; k++) idx.push(i0 + k * 2, i0 + k * 2 + 1, i0 + k * 2 + 2, i0 + k * 2 + 1, i0 + k * 2 + 3, i0 + k * 2 + 2);
    }
    const tuft = new BufferGeometry();
    tuft.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    tuft.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    tuft.setIndex(idx);
    const grassMat = new MeshLambertMaterial({ side: DoubleSide });
    grassMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.wind);
      sh.vertexShader = 'uniform float uTime; varying float vH;\n' + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        vH = position.y;
        float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 1.3;
        transformed.x += (sin(uTime * 1.3 + ph) + 0.4 * sin(uTime * 3.1 + ph * 2.0)) * 0.06 * vH * vH;`);
      sh.fragmentShader = 'varying float vH;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.4 + 0.75 * vH;');
    };
    const grass = scatter(2800, 0.7, 8.5, 0.7, (x, z) => {
      const h = 0.035 + r() * r() * 0.16 * smoothstep(0.6, 3, Math.hypot(x, z)) + r() * 0.03;
      return new Matrix4().compose(p.set(x, 0, z), q.setFromAxisAngle(up, r() * 6.28), s.set(h * 0.9 + 0.03, h, h * 0.9 + 0.03));
    });
    this.instanced(scene, tuft, grassMat, grass, () => new Color().setHSL(0.17 + r() * 0.07, 0.42, 0.2 + r() * 0.12));

    // Dökülmüş yapraklar
    const leaf = new CircleGeometry(0.015, 8).rotateX(-Math.PI / 2).scale(1.5, 1, 0.85);
    const lp = leaf.attributes.position;
    for (let i = 0; i < lp.count; i++) lp.setY(i, (lp.getX(i) ** 2 + lp.getZ(i) ** 2 * 2) * 9);
    leaf.computeVertexNormals();
    const leaves = scatter(900, 0.45, 6, 0.8, (x, z) => {
      const k = 0.7 + r() * 0.8;
      const tilt = new Quaternion().setFromAxisAngle(new Vector3(r() - 0.5, 0, r() - 0.5).normalize(), r() * 0.5);
      return new Matrix4().compose(p.set(x, 0.006 + r() * 0.008, z), q.setFromAxisAngle(up, r() * 6.28).multiply(tilt), s.set(k, k, k));
    });
    this.instanced(scene, leaf, new MeshLambertMaterial({ side: DoubleSide }), leaves, () => new Color().setHSL(0.04 + r() * 0.06, 0.6, 0.07 + r() * 0.1));
  }

  private instanced(scene: Scene, g: BufferGeometry, m: Material, list: Matrix4[], color: () => Color) {
    const mesh = new InstancedMesh(g, m, list.length);
    list.forEach((x, i) => { mesh.setMatrixAt(i, x); mesh.setColorAt(i, color()); });
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  setDust(v: number) { this.ground.uDust.value = clamp(v, 0, 1); }

  tick(time: number) { this.wind.uTime.value = time; }

  /** Günün evresi, 0..1 arası döner. */
  setPhase(t: number) {
    t -= Math.floor(t);
    const i = PHASES.findIndex((p) => p.at > t) - 1;
    const a = PHASES[i], b = PHASES[i + 1], k = smoothstep(a.at, b.at, t);
    const tmp = new Color();
    const mix = (c: Color, x: string, y: string) => c.set(x).lerp(tmp.set(y), k);
    mix(this.sun.color, a.sun, b.sun);
    this.sun.intensity = lerp(a.power, b.power, k);
    mix(this.hemi.color, a.sky, b.sky);
    mix(this.hemi.groundColor, a.soil, b.soil);
    this.hemi.intensity = lerp(a.fill, b.fill, k);
    mix(this.fog.color, a.horizon, b.horizon);
    this.fog.near = lerp(a.near, b.near, k);
    const el = (lerp(a.elev, b.elev, k) * Math.PI) / 180, az = (lerp(a.az, b.az, k) * Math.PI) / 180;
    const u = this.sky.uniforms;
    u.dir.value.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    this.sun.position.copy(u.dir.value).multiplyScalar(11);
    u.sun.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.6);
    mix(u.top.value, a.top, b.top);
    u.horizon.value.copy(this.fog.color);
    u.stars.value = this.night = lerp(a.stars, b.stars, k);
  }
}
