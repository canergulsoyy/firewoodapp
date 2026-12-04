import { Color, MeshStandardMaterial, type IUniform, type Texture } from 'three';
import type { TreeAtlas } from './textures';

// Tür başına: ilkbahar odunu, yaz odunu, öz odun, kabuk, kabuk yarığı.
const COLORS = [
  ['#e2bd85', '#a9672f', '#c98d52', '#6b5546', '#2c211b'],
  ['#d3b07c', '#8f6a40', '#a67c4c', '#75695b', '#302921'],
  ['#e3bf98', '#bd8a62', '#cf9c74', '#8b867b', '#5f5a52'],
  ['#ecd8b2', '#c9a674', '#dcbd8e', '#d9d4c7', '#3a342f'],
].flat().map((c) => new Color(c));

const VERTEX = /* glsl */ `
attribute vec3 aLog;
attribute float aFace;
attribute float aRow;
uniform highp sampler2D uShape;
varying vec3 vLog;
varying float vFace;
flat varying vec4 vT0;
flat varying vec4 vT1;
flat varying vec4 vT2;
flat varying vec4 vT3;
flat varying float vRow;
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uRings;
uniform vec3 uColors[20];
uniform float uChar;
uniform float uTime;
varying vec3 vLog;
varying float vFace;
flat varying vec4 vT0;
flat varying vec4 vT1;
flat varying vec4 vT2;
flat varying vec4 vT3;
flat varying float vRow;
float woodRough;
float woodBump;
float woodGlow;
vec3 woodTilt;

vec3 barkColor(float th, vec3 p, int sp, out float bump) {
  // Açının ±π dikişinde türev sıçrar; iki açılımdan sürekli olanı seç.
  float a = th / 6.2831853;
  float b = fract(a + 0.5) - 0.5;
  a = fract(a);
  float u = fwidth(a) < fwidth(b) ? a : b;
  float turns = max(1.0, floor(vT0.x * 14.0 + 0.5));
  vec2 q = vec2(u * turns, p.y * 1.1 + vT2.w);
  vec4 n = texture2D(uNoise, q);
  vec4 m = texture2D(uNoise, vec2(u * turns * 3.0, p.y * 2.6 + vT2.w));
  vec3 hi = uColors[sp * 5 + 3], lo = uColors[sp * 5 + 4];
  // Türe göre levha boyu: çam, meşe, kayın, huş
  vec2 size = sp == 0 ? vec2(1.0, 0.75) : sp == 1 ? vec2(2.0, 0.62) : sp == 2 ? vec2(1.0, 6.0) : vec2(1.0, 8.2);
  float warp = sp < 2 ? 0.15 : 0.0;
  vec4 s = texture2D(uNoise, q * size + (n.ra - 0.5) * warp + (m.ra - 0.5) * warp * 0.35);
  float h;
  if (sp == 0) {            // karaçam: levhalar
    h = smoothstep(0.0, 0.6, s.g);
    h *= 0.45 + 0.8 * m.r;
    hi = mix(hi, vec3(0.30, 0.13, 0.06), smoothstep(0.45, 0.7, n.a) * 0.6);
  } else if (sp == 1) {     // meşe: dikey sırtlar
    h = smoothstep(0.02, 0.55, s.g) * (0.6 + 0.55 * m.r);
  } else if (sp == 2) {     // kayın: düz, lekeli
    h = 0.45 + 0.6 * m.r - 0.5 * smoothstep(0.56, 0.66, s.r) * smoothstep(0.45, 0.6, n.r);
    hi = mix(hi, hi * vec3(0.72, 0.8, 0.68), smoothstep(0.5, 0.7, n.a));
  } else {                  // huş: yatay çizgiler
    h = 1.0 - smoothstep(0.6, 0.68, s.r) * smoothstep(0.4, 0.55, n.a);
    h *= 0.85 + 0.15 * m.r;
  }
  bump = h * (sp == 2 || sp == 3 ? 0.0008 : 0.0034);
  return mix(lo, hi, h);
}

float crackAt(float c, vec2 p, float R) {
  vec2 dir = vec2(cos(c), sin(c));
  float al = dot(p, dir) / R;
  float ac = abs(dot(p, vec2(-dir.y, dir.x)) + (sin(al * 19.0 + c * 7.0) + 0.6 * sin(al * 47.0 + c)) * 0.0016);
  float wd = 0.0034 * smoothstep(0.0, 0.5, al) * (1.0 - smoothstep(0.84, 0.95, al));
  return step(-5.0, c) * step(0.0002, wd) * (1.0 - smoothstep(wd * 0.5, wd + 0.0008, ac));
}

vec3 woodColor() {
  vec3 p = vLog;
  int sp = int(vT1.w + 0.5);
  float th = atan(p.z, p.x);
  float R = vT0.x * (1.0 + 0.08 * cos(th + vT0.y) + 0.045 * cos(2.0 * th + vT0.z) + 0.018 * cos(3.0 * th + vT0.w));
  float r = length(p.xz);
  float bump;
  vec3 col;
  woodGlow = 0.0;
  woodTilt = vec3(0.0);

  // Budak: özden dışa giden koni
  float knot = 0.0, knotRing = 0.0;
  if (vT1.z > 0.0) {
    vec3 ax = normalize(vec3(cos(vT1.x), 0.35, sin(vT1.x)));
    vec3 o = vec3(0.0, vT1.y - 0.04, 0.0);
    float along = max(0.0, dot(p - o, ax));
    float d = length(p - o - ax * along);
    float s = vT1.z * (0.25 + 0.75 * along / vT0.x);
    knot = 1.0 - smoothstep(s * 0.85, s * 1.1, d);
    knotRing = d / s;
  }

  if (vFace < 0.5) {
    col = barkColor(th, p, sp, bump);
    col = mix(col, uColors[sp * 5 + 4], smoothstep(0.35, 0.0, abs(knotRing - 1.0)) * step(0.001, vT1.z));
    woodRough = 0.92;
  } else {
    vec4 n = texture2D(uNoise, p.xz * 2.3 + p.y * vec2(0.35, 0.21) + vT2.w);
    vec4 w = texture2D(uNoise, vec2(th * 0.159 + vT2.w, p.y * 0.8));
    float u = r / R;
    float swirl = vT1.z > 0.0 ? exp(-max(0.0, knotRing - 1.0) * 1.1) : 0.0;
    float ringU = u + (n.r - 0.5) * 0.035 * u + (vFace > 1.5 ? (w.r - 0.5) * 0.05 * u : 0.0) + swirl * 0.06 * u;
    ringU = clamp(ringU, 0.0, 0.999);
    vec4 ring = texture2D(uRings, vec2(ringU, (vRow + 0.5) / 64.0));
    float px = fwidth(ringU) * 1024.0;
    float late = mix(mix(ring.r, ring.a, smoothstep(1.0, 4.0, px)), ring.b, smoothstep(6.0, 12.0, px));
    float heart = 1.0 - smoothstep(0.5, 0.62, u + (n.a - 0.5) * 0.12);
    vec3 early = mix(uColors[sp * 5], uColors[sp * 5 + 2], heart * 0.75);
    col = mix(early, uColors[sp * 5 + 1] * 0.72, late * (vFace > 1.5 ? 0.7 : 0.95));
    woodRough = 0.78;

    if (vFace > 1.5) {
      // Yarık yüzü: boyuna lifler
      float fib = texture2D(uNoise, vec2((p.x + p.z * 1.37) * 9.0, p.y * 0.7 + vT2.w)).r;
      float fine = texture2D(uNoise, vec2((p.x * 1.21 - p.z) * 26.0, p.y * 1.3)).r;
      col *= 0.78 + 0.3 * fib + 0.16 * fine;
      bump = fib * 0.0035 + fine * 0.0012;
    } else {
      // Testere kesiği: halkalar, kuruma çatlakları, testere izi
      col *= 0.86 + 0.2 * n.a;
      float saw = texture2D(uNoise, vec2(dot(p.xz, vec2(0.8, 0.6)) * 14.0, dot(p.xz, vec2(-0.6, 0.8)) * 0.5)).r;
      col *= 0.9 + 0.18 * saw;
      bump = saw * 0.0008;
      float crack = max(max(crackAt(vT2.x, p.xz, R), crackAt(vT2.y, p.xz, R)), crackAt(vT2.z, p.xz, R));
      col *= 1.0 - 0.88 * crack;
      bump -= crack * 0.004;
    }
    // Yangın izi yalnızca gövdenin bir yanında
    float side = smoothstep(0.1, 0.5, cos(th - vT2.x - 1.2));
    col = mix(col, vec3(0.018, 0.013, 0.01), ring.g * side * 0.9);
    float kr = 0.5 + 0.5 * sin(knotRing * 22.0);
    col = mix(col, mix(uColors[sp * 5 + 1] * 0.45, uColors[sp * 5 + 1] * 0.8, kr), knot * 0.9);
    // Doğum yılının halkası
    float fw = fwidth(ringU) + 0.001;
    float born = smoothstep(vT3.x - fw, vT3.x + fw, ringU) * (1.0 - smoothstep(vT3.y - fw, vT3.y + fw, ringU)) * step(0.0001, vT3.y);
    col = mix(col, vec3(0.62, 0.045, 0.012), born * 0.9);
    // Kabuk halkası
    float rim = smoothstep(0.935, 0.95, u + (n.r - 0.5) * 0.03);
    col = mix(col, uColors[sp * 5 + 4] * 1.3, rim);
    woodRough = mix(woodRough, 0.95, rim);
  }

  if (uChar > 0.0) {
    vec4 c = texture2D(uNoise, vec2(th * 0.95, p.y * 3.4) + vT2.w);
    float e = 1.0 - smoothstep(0.0, 0.16, c.g);
    float breath = texture2D(uNoise, vec2(th * 0.11, p.y * 0.9 - uTime * 0.035)).r;
    woodGlow = e * uChar * smoothstep(0.34, 0.66, breath) * (0.8 + 0.2 * sin(uTime * 2.1 + c.r * 20.0)) * smoothstep(-0.14, 0.06, p.y) * 1.3;
    // Kömür ışığı yutar; kenarlarda ince kül
    col = vec3(0.0016) + vec3(0.011, 0.0105, 0.01) * smoothstep(0.5, 0.72, c.a) * c.r;
    bump = 0.0;
    woodTilt = (vec3(c.r, c.a, texture2D(uNoise, vec2(th * 1.9, p.y * 9.0)).r) - 0.5) * 1.6;
  }
  woodBump = bump;
  return col;
}
`;

/** woodBump yüksekliğinden normal sapması. Uzakta kapanır. */
export const BUMP = /* glsl */ `
{
  vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition);
  vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
  float det = dot(dx, r1);
  float px = length(dx) + length(dy);
  float fade = 1.0 - smoothstep(0.004, 0.014, px);
  vec3 g = sign(det) * (dFdx(woodBump) * r1 + dFdy(woodBump) * r2) * fade;
  normal = normalize(abs(det) * normal + clamp(g, -abs(det) * 0.7, abs(det) * 0.7));
}
`;

export interface WoodUniforms { [k: string]: IUniform; uTime: IUniform<number>; uChar: IUniform<number> }

/** Damarı pikselin kütükteki 3B konumundan hesaplayan malzeme. Doku dosyası ve UV yok. */
export function woodMaterial(noise: Texture, atlas: TreeAtlas, char = 0): MeshStandardMaterial & { wood: WoodUniforms } {
  const m = new MeshStandardMaterial({ roughness: 0.8, metalness: 0 }) as MeshStandardMaterial & { wood: WoodUniforms };
  m.wood = {
    uNoise: { value: noise }, uRings: { value: atlas.rings }, uShape: { value: atlas.shape },
    uColors: { value: COLORS }, uChar: { value: char }, uTime: { value: 0 },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.wood);
    s.vertexShader = VERTEX + s.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      vLog = aLog; vFace = aFace; vRow = aRow;
      int row = int(aRow + 0.5);
      vT0 = texelFetch(uShape, ivec2(0, row), 0);
      vT1 = texelFetch(uShape, ivec2(1, row), 0);
      vT2 = texelFetch(uShape, ivec2(2, row), 0);
      vT3 = texelFetch(uShape, ivec2(3, row), 0);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAGMENT)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = woodColor();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = woodRough;')
      .replace('#include <normal_fragment_maps>', BUMP + 'normal = normalize(normal + woodTilt);')
      // Kömür parlamaz
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (uChar > 0.0) { material.specularColorBlended *= 0.06; material.specularF90 *= 0.06; }')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(2.6, 0.5, 0.06) * woodGlow;');
  };
  m.customProgramCacheKey = () => 'wood';
  return m;
}
