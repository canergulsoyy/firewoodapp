import { CatmullRomCurve3, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Scene, Shape, TubeGeometry, Vector3 } from 'three';

const DOWN = 0.12, HOLD = 0.1, UP = 0.3;
const REACH = 0.78;

/** Balta. Ağzı vuruş noktasında, sap izleyiciye (+z) uzanır. */
export class Axe {
  private root = new Group();
  private arm = new Group();
  private t = -1;
  private hold = HOLD;
  private onHit: (() => void) | null = null;

  constructor(scene: Scene) {
    const s = new Shape();
    s.moveTo(-0.062, 0);
    s.quadraticCurveTo(0, -0.014, 0.062, 0);
    s.quadraticCurveTo(0.034, 0.05, 0.03, 0.098);
    s.lineTo(0.03, 0.142);
    s.lineTo(-0.03, 0.142);
    s.lineTo(-0.03, 0.098);
    s.quadraticCurveTo(-0.036, 0.05, -0.062, 0);
    const g = new ExtrudeGeometry(s, { depth: 0.034, bevelEnabled: false, curveSegments: 8, steps: 1 });
    g.translate(0, 0, -0.017).rotateY(Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * Math.min(1, 0.05 + Math.max(0, p.getY(i)) / 0.11));
    g.computeVertexNormals();
    const steel = new Mesh(g, new MeshStandardMaterial({ color: '#8d9298', roughness: 0.38, metalness: 0.35 }));
    const curve = new CatmullRomCurve3(
      [[-0.045, 0.118], [0.1, 0.118], [0.34, 0.102], [0.58, 0.11], [0.72, 0.085]].map(([z, y]) => new Vector3(0, y, z)),
    );
    const tube = new TubeGeometry(curve, 20, 0.0165, 8).scale(0.78, 1, 1);
    const handle = new Mesh(tube, new MeshStandardMaterial({ color: '#a5713f', roughness: 0.6 }));
    for (const m of [steel, handle]) {
      m.castShadow = true;
      m.position.set(0, -0.1, -REACH);
      this.arm.add(m);
    }
    this.arm.position.set(0, 0.1, REACH);
    this.root.add(this.arm);
    this.root.visible = false;
    scene.add(this.root);
  }

  /** Derleme için baltayı bir kare görünür kılar. */
  warm(on: boolean) { this.root.visible = on; }

  get busy() { return this.t >= 0 && this.t < DOWN; }
  get visible() { return this.root.visible; }

  /** dir: vuruşun yatay yönü, izleyiciden uzağa. */
  swing(at: Vector3, dirX: number, dirZ: number, stuck: boolean, onHit: () => void) {
    this.root.position.copy(at);
    this.root.rotation.set(0, Math.atan2(-dirX, -dirZ), 0);
    this.root.visible = true;
    this.t = 0;
    this.hold = stuck ? 0.42 : HOLD;
    this.onHit = onHit;
  }

  update(dt: number) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= DOWN && this.onHit) {
      const f = this.onHit;
      this.onHit = null;
      f();
    }
    const back = this.t - DOWN - this.hold;
    let a: number;
    if (this.t < DOWN) a = 1.25 * (1 - (this.t / DOWN) ** 2);
    else if (back < 0) a = -0.05 * Math.exp(-(this.t - DOWN) * 30);
    else a = 1.5 * (back / UP) ** 2;
    this.arm.rotation.x = a;
    this.arm.scale.setScalar(back > UP * 0.6 ? Math.max(0.001, 1 - (back - UP * 0.6) / (UP * 0.4)) : 1);
    if (back > UP) {
      this.t = -1;
      this.root.visible = false;
    }
  }
}
