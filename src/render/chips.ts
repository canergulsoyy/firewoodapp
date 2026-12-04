import { BoxGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedMesh, MeshLambertMaterial, Object3D, Scene, type Vector3 } from 'three';

const N = 180;

/** Vuruşta sıçrayan yongalar. Düşen yerde kalır, sıra gelince yeniden kullanılır. */
export class Chips {
  private mesh = new InstancedMesh(new BoxGeometry(0.02, 0.003, 0.008), new MeshLambertMaterial({ side: DoubleSide }), N);
  private p = new Float32Array(N * 3);
  private v = new Float32Array(N * 3);
  private live = new Uint8Array(N);
  private next = 0;
  private o = new Object3D();

  constructor(scene: Scene) {
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.o.scale.setScalar(0);
    this.o.updateMatrix();
    const c = new Color();
    for (let i = 0; i < N; i++) {
      this.mesh.setMatrixAt(i, this.o.matrix);
      this.mesh.setColorAt(i, c.setHSL(0.085, 0.55, 0.24 + Math.random() * 0.16));
    }
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }

  emit(at: Vector3, count: number) {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (i + 1) % N;
      const a = Math.random() * 6.283, s = 0.4 + Math.random() * 1.5;
      this.p.set([at.x, at.y, at.z], i * 3);
      this.v.set([Math.cos(a) * s, 0.8 + Math.random() * 2, Math.sin(a) * s], i * 3);
      this.live[i] = 1;
    }
  }

  update(dt: number) {
    let dirty = false;
    for (let i = 0; i < N; i++) {
      if (!this.live[i]) continue;
      dirty = true;
      const k = i * 3;
      this.v[k + 1] -= 9.8 * dt;
      for (let j = 0; j < 3; j++) this.p[k + j] += this.v[k + j] * dt;
      const ground = this.p[k + 1] < 0.006;
      if (ground) { this.p[k + 1] = 0.006; this.live[i] = 0; }
      this.o.position.set(this.p[k], this.p[k + 1], this.p[k + 2]);
      const spin = ground ? 0 : this.p[k + 1] * 25;
      this.o.rotation.set(spin, i * 2.4, spin * 0.6);
      this.o.scale.setScalar(0.6 + (i % 7) * 0.14);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
