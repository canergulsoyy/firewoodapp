import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Euler, Matrix4, Mesh, Quaternion, Scene, Sphere, Vector3, type Material } from 'three';
import { centroid, type Piece } from '../core/polygon';
import type { P2, Slot } from '../core/stack';
import { RACK } from './environment';

const LAY = new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0));
const Z = new Vector3(0, 0, 1);
const ONE = new Vector3(1, 1, 1);
const VERTS = 90_000, INDICES = 260_000;
const SIZES = { position: 3, normal: 3, aLog: 3, aFace: 1, aRow: 1 };

/** Yatırılmış parçanın önden görünen kesiti. */
export function frontOutline(piece: Piece): P2[] {
  const c = centroid(piece.poly);
  return piece.poly.map((p) => ({ x: p.x - c.x, y: c.z - p.z }));
}

export function slotPose(slot: Slot, depth: number): { pos: Vector3; quat: Quaternion } {
  return {
    pos: new Vector3(RACK.x + slot.x, RACK.y + slot.y, RACK.z + depth),
    quat: new Quaternion().setFromAxisAngle(Z, slot.angle).multiply(LAY),
  };
}

/**
 * Bütün istif tek ağ, tek çizim çağrısı. Odun hep sona eklenir ve sondan alınır;
 * çıkarmak için çizilen aralığı kısaltmak yeter.
 */
export class Pile {
  private geo = new BufferGeometry();
  private ends: { v: number; i: number }[] = [];

  constructor(scene: Scene, material: Material) {
    for (const [name, size] of Object.entries(SIZES)) {
      this.geo.setAttribute(name, new BufferAttribute(new Float32Array(VERTS * size), size).setUsage(DynamicDrawUsage));
    }
    this.geo.setIndex(new BufferAttribute(new Uint32Array(INDICES), 1).setUsage(DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.geo.boundingSphere = new Sphere(new Vector3(RACK.x, 0.45, RACK.z), 1.3);
    const mesh = new Mesh(this.geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }

  /** Geometriyi kopyalar; verileni sonra silmek güvenlidir. */
  push(geo: BufferGeometry, pos: Vector3, quat: Quaternion) {
    const at = this.ends.at(-1) ?? { v: 0, i: 0 };
    const src = geo.index!, n = geo.attributes.position.count;
    if (at.v + n > VERTS || at.i + src.count > INDICES) {
      this.ends.push(at); // yer kalmadı: sayıda var, görünmez
      return;
    }
    const placed = geo.clone().applyMatrix4(new Matrix4().compose(pos, quat, ONE));
    for (const [name, size] of Object.entries(SIZES)) this.write(this.geo.getAttribute(name) as BufferAttribute, placed.getAttribute(name).array, at.v * size);
    this.write(this.geo.index!, Uint32Array.from(src.array, (k) => k + at.v), at.i);
    this.ends.push({ v: at.v + n, i: at.i + src.count });
    this.geo.setDrawRange(0, at.i + src.count);
  }

  pop() {
    this.ends.pop();
    this.geo.setDrawRange(0, this.ends.at(-1)?.i ?? 0);
  }

  clear() {
    this.ends.length = 0;
    this.geo.setDrawRange(0, 0);
  }

  private write(target: BufferAttribute, data: ArrayLike<number>, at: number) {
    (target.array as Float32Array).set(data, at);
    target.addUpdateRange(at, data.length);
    target.needsUpdate = true;
  }
}
