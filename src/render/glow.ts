import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Object3D, Scene, Vector3 } from 'three';
import { centroid, type P } from '../core/polygon';

const MAX = 64;
/** Kesit kenarına göre şeridin içten dışa genişliği (metre) ve parlaklığı. */
const BANDS = [[-0.012, 0], [-0.002, 1], [0.003, 1], [0.03, 0]];

/** Rekor kıran kesitin çevresindeki altın çerçeve. WebGL çizgileri bir piksel kaldığı için şerit kullanılır. */
export class Glow {
  private t = 0;
  private mesh: Mesh<BufferGeometry, MeshBasicMaterial>;

  constructor(scene: Scene) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(MAX * BANDS.length * 3), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(MAX * BANDS.length * 3), 3));
    g.setIndex(new BufferAttribute(new Uint16Array(MAX * (BANDS.length - 1) * 6), 1));
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  get on() { return this.mesh.visible; }

  /** Çerçevenin dünyadaki yeri. */
  get top() { return this.mesh.getWorldPosition(new Vector3()); }

  /** Çerçeve odunun (host) üst yüzüne yapışır, onunla düşer. */
  show(poly: P[], y: number, host: Object3D) {
    const g = this.mesh.geometry, pos = g.attributes.position as BufferAttribute, col = g.attributes.color as BufferAttribute, idx = g.index!;
    const c = centroid(poly), n = Math.min(MAX, poly.length), w = BANDS.length;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const p = poly[i], l = Math.hypot(p.x - c.x, p.z - c.z) || 1;
      BANDS.forEach(([off, light], j) => {
        // Üst yüz shader'da biraz daraldığı için kenar %2,5 içeridedir.
        const s = 0.975 + off / l;
        pos.setXYZ(i * w + j, (p.x - c.x) * s, 0, (p.z - c.z) * s);
        col.setXYZ(i * w + j, 2.4 * light, 1.45 * light, 0.3 * light);
        if (j === w - 1) return;
        const a = i * w + j, b = ((i + 1) % n) * w + j;
        for (const v of [a, b, a + 1, a + 1, b, b + 1]) idx.setX(k++, v);
      });
    }
    g.setDrawRange(0, k);
    pos.needsUpdate = col.needsUpdate = idx.needsUpdate = true;
    this.mesh.position.set(0, y, 0);
    host.add(this.mesh);
    this.t = 0;
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
    this.mesh.removeFromParent();
  }

  update(dt: number) {
    if (!this.on) return;
    this.t += dt;
    this.mesh.material.opacity = Math.min(1, this.t * 4) * (0.8 + 0.2 * Math.cos(this.t * 4));
  }
}
