import { Box3, BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Scene, Vector2, Vector3, type BufferGeometry as Geo, type Material } from 'three';
import type { Audio } from './audio';
import { area, centroid, replay, wholeLog, type P, type Piece } from './core/polygon';
import { makeBody, World, type Body, type V3 } from './core/physics';
import { matchShape, type Match } from './core/shapes';
import { carve, cleave, crosses, hitsNeeded, MASTER } from './core/strike';
import { Stack } from './core/stack';
import { LOG_HEIGHT, makeTree, type Tree } from './core/tree';
import type { Axe } from './render/axe';
import type { CameraRig } from './render/camera';
import type { Chips } from './render/chips';
import { FIRE, RACK, STUMP, type Environment } from './render/environment';
import type { Fire } from './render/fire';
import { Glow } from './render/glow';
import { frontOutline, slotPose, type Pile } from './render/pile';
import type { TreeAtlas } from './render/textures';
import { COARSE, FINE, woodGeometry, type Detail } from './render/woodGeometry';
import { lang } from './lang';
import { store, type SaveData, type SavedPiece } from './save';
import { percent, type UI } from './ui';

/** Sıradaki kütük ve neden geldiği. */
export type Order =
  | { kind: 'free'; tree: Tree }
  | { kind: 'daily'; tree: Tree; day: number }
  | { kind: 'year' | 'gift'; tree: Tree; note: string };
export interface Run { hits: number; clean: number }

/** off: parçanın kütükteki yerinden kayması. worn: yediği ama yarmayan vuruşlar. */
interface Standing { piece: Piece; mesh: Mesh; off: P; worn: number }
interface Loose { piece: Piece; mesh: Mesh; body: Body }
interface Tween { t: number; dur: number; delay: number; step: (k: number) => void; end?: () => void }

export interface Deps {
  scene: Scene; wood: Material; atlas: TreeAtlas; rig: CameraRig; env: Environment; fire: Fire;
  axe: Axe; chips: Chips; pile: Pile; audio: Audio; ui: UI; save: SaveData;
}

const STAND_Y = STUMP.height;
/** Odun sayılan en küçük parça, kütük kesitine oranla. */
const SLIVER = 0.012;
/** Yarılıp ayakta kalan parçaların arası (metre). */
const GAP = 0.02;
/** Yan yana ayakta duran en çok parça; fazlası altlıktan taşar. */
const ROW = 7;
const ease = (k: number) => k * k * (3 - 2 * k);
const rackBox = new Box3(
  new Vector3(RACK.x - RACK.width / 2 - 0.1, 0, RACK.z - 0.22),
  new Vector3(RACK.x + RACK.width / 2 + 0.1, 0.95, RACK.z + 0.22),
);
const logBox = new Box3(new Vector3(-0.1, STAND_Y, -0.1), new Vector3(0.1, STAND_Y + LOG_HEIGHT, 0.1));
const fireBox = new Box3(new Vector3(FIRE.x - 0.38, 0, FIRE.z - 0.38), new Vector3(FIRE.x + 0.38, 0.8, FIRE.z + 0.38));

/** Kayıttaki odunu ağacından yeniden keser. */
export function restore(s: Pick<SavedPiece, 'seed' | 'path' | 'span'>): Piece | null {
  const piece = replay(makeTree(s.seed), s.path);
  return piece && s.span ? { ...piece, span: s.span } : piece;
}

export class Game {
  /** Altlıkta duran parçalar, ilk kesiğin bir yanından öbürüne sıralı. */
  private standing: Standing[] = [];
  /** Bu kütükten düşen, şekle en çok benzeyen odun. */
  private best: Match | null = null;
  private glow: Glow;
  private loose: Loose[] = [];
  private tweens: Tween[] = [];
  private world = new World(STUMP);
  private stack = new Stack(RACK.width, RACK.height);
  private ray = new Raycaster();
  private guide: Mesh;
  private phase: number;
  private waited = 0;
  private between = false;
  private log!: Order;
  private queued: Order | null = null;
  private run: Run = { hits: 0, clean: 0 };
  private finished = false;
  /** Odak ateşinde sahne akşama döner. */
  evening = false;
  onDone: (o: Order, run: Run) => void = () => {};
  /** İstife uçmakta olan odun sayısı. */
  private flying = 0;

  constructor(private d: Deps) {
    this.phase = d.save.phase;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    this.guide = new Mesh(g, new MeshBasicMaterial({ color: '#160d07', transparent: true, opacity: 0.5, depthWrite: false, side: 2 }));
    this.guide.frustumCulled = false;
    this.guide.visible = false;
    d.scene.add(this.guide);
    this.glow = new Glow(d.scene);

    // Eski kayıttaki ağaçları geri kur; bozuk parça varsa atla.
    d.save.pile = d.save.pile.filter((s) => {
      const piece = restore(s);
      if (!piece) return false;
      this.shelve(piece, s);
      return true;
    });
    this.report();
    this.newLog();
    if (!d.save.logs) d.ui.say(lang('Kütüğe dokun, yar.', 'Tap the log to split it.'), 0);
  }

  /** Gölge haritaları yalnızca bir şey hareket ederken yenilenir. */
  get moving() {
    return this.tweens.length > 0 || !this.world.resting || this.d.axe.visible || Math.abs(this.hour - this.phase) > 0.004;
  }

  private get hour() { return this.evening ? Math.floor(this.d.save.phase) + 0.62 : this.d.save.phase; }

  get settled() { return !this.flying && !this.between && !this.loose.length; }

  /** Kütüğe dokunulmadıysa hemen değiştirir, yoksa sıraya koyar. */
  order(o: Order) {
    const [b] = this.standing;
    if (this.log.kind === o.kind && this.log.tree.seed === o.tree.seed && !this.finished) return;
    if (this.settled && b && this.standing.length === 1 && !b.piece.path.length && !b.worn && !this.d.axe.visible) {
      this.drop(b.mesh);
      this.newLog(o);
    } else {
      this.queued = o;
      this.d.ui.say(lang('Önce bu kütüğü bitir, sıradaki seninki.', 'Finish this log first. Yours is next.'));
    }
  }

  update(dt: number) {
    const { env } = this.d;
    this.phase += (this.hour - this.phase) * Math.min(1, dt * 0.8);
    env.setPhase(this.phase);

    this.world.step(dt);
    for (const l of this.loose) {
      l.mesh.position.fromArray(l.body.pos);
      l.mesh.quaternion.fromArray(l.body.quat);
    }
    for (const t of [...this.tweens]) {
      t.t += dt;
      const k = (t.t - t.delay) / t.dur;
      if (k < 0) continue;
      t.step(Math.min(1, k));
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(t), 1);
        t.end?.();
      }
    }
    this.glow.update(dt);
    if (this.glow.on) {
      const top = this.glow.top;
      top.y += 0.07;
      this.d.ui.badgeAt(top.project(this.d.rig.camera));
    }
    if (!this.standing.length && this.loose.length && !this.between) {
      this.waited += dt;
      if ((this.world.resting && this.waited > (this.glow.on ? 1.8 : 0.35)) || this.waited > 2.2) this.gather();
    }
    this.aim();
  }

  // --- Girdi ---

  tap(x: number, y: number) {
    const hit = this.pick(x, y);
    if (hit) return this.strike(hit.target, hit.at);
    const ray = this.ray.ray;
    // Aralıktan geçen dokunuş arkadaki istife ya da ateşe gitmesin.
    if (this.standing.length && ray.intersectsBox(logBox)) return;
    if (ray.intersectsBox(rackBox) || ray.intersectsBox(fireBox)) this.feed();
  }

  strikeCenter() {
    // Klavyede nişan yok: bakış yönünde bölünebilen en büyük parça ortasından yarılır.
    const all = this.standing.map((b) => ({ b, c: centroid(b.piece.poly) })).sort((p, q) => area(q.b.piece.poly) - area(p.b.piece.poly));
    const t = all.find(({ b, c }) => this.plan(b, c)) ?? all[0];
    if (t) this.strike(t.b, t.c);
  }

  feed(delay = 0) {
    const { save, pile, scene, wood, atlas, fire, audio } = this.d;
    if (this.flying) return;
    const last = save.pile.pop();
    if (!last) return;
    pile.pop();
    this.stack.pop();
    const piece = restore(last)!;
    const mesh = new Mesh(woodGeometry(piece, atlas.row(piece.tree), COARSE), wood);
    mesh.castShadow = true;
    const from = slotPose(last.slot, last.depth);
    mesh.position.copy(from.pos);
    mesh.quaternion.copy(from.quat);
    scene.add(mesh);
    this.fly(mesh, from.pos, from.quat, FIRE.clone().setY(0.2), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0.4).normalize(), 1.2), 0.5, 0.7, delay, () => {
      this.drop(mesh);
      fire.feed();
      audio.flare();
    });
    audio.knock(1.5);
    this.report();
    store(save);
  }

  // --- Kesim ---

  /** at: dokunulan yerin kütükteki karşılığı, parçanın kayması düşülmüş. */
  private pick(x: number, y: number): { target: Standing; at: P } | null {
    this.ray.setFromCamera(new Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.d.rig.camera);
    const hit = this.ray.intersectObjects(this.standing.map((b) => b.mesh), false)[0];
    const target = hit && this.standing.find((b) => b.mesh === hit.object);
    if (!target) return null;
    const c = centroid(target.piece.poly), m = target.mesh.position;
    return { target, at: { x: hit.point.x - m.x + c.x, z: hit.point.z - m.z + c.z } };
  }

  private plan({ piece }: Standing, at: P) {
    const f = this.d.rig.camera.getWorldDirection(new Vector3());
    const strike = carve(piece, at.x, at.z, Math.atan2(f.z, f.x));
    if (!strike || (this.standing.length >= ROW && !crosses(piece, strike.angle))) return null;
    const parts = cleave(piece, strike);
    return parts && { strike, ...parts };
  }

  /** Dokunulan parçayı ikiye yarar. */
  private strike(b: Standing, point: P) {
    const { axe, rig, ui, audio } = this.d;
    if (axe.busy) return;
    const plan = this.plan(b, point);
    if (!plan) return ui.say(lang('Bu yönde yeter. Kütüğü çevir, çapraz vur.', 'Enough cuts this way. Turn the log and strike across.'));
    ui.hush();
    const { cut, halves, strike: { angle, grain } } = plan;
    const f = rig.camera.getWorldDirection(new Vector3()).setY(0).normalize();
    const at = new Vector3((cut.a.x + cut.b.x) / 2 + b.off.x, STAND_Y + b.piece.tree.height - 0.012, (cut.a.z + cut.b.z) / 2 + b.off.z);
    const stuck = b.worn + 1 < hitsNeeded(b.piece, grain);

    axe.swing(at, f.x, f.z, stuck, () => {
      this.impact(at, stuck);
      if (stuck) {
        b.worn++;
        audio.stuck();
        ui.say(grain === 'knot' ? lang('Budağa geldi. Bir daha vur ya da çevir.', 'You hit a knot. Strike again or turn the log.') : lang('Damara ters geldi. Bir daha vur ya da çatlağa paralel dur.', 'That was against the grain. Strike again or line up with a crack.'));
        const lean = (Math.random() - 0.5) * 0.08;
        this.tween(0.2, 0, (k) => { b.mesh.rotation.set(lean * Math.sin(k * Math.PI), 0, lean * Math.sin(k * Math.PI)); });
      } else {
        if (grain === 'clean') this.run.clean++;
        audio.split(grain === 'clean');
        if (crosses(b.piece, angle)) this.fell(b, halves, angle, grain === 'clean' ? 1.25 : 1);
        else this.part(b, halves, angle);
        this.tell();
      }
      this.score();
    });
  }

  /** İlk eksen: yarılar ayakta kalır, bütün sıra kesiğin iki yanına açılır. */
  private part(b: Standing, halves: [Piece, Piece], angle: number) {
    const first = halves[0].path[2], i = this.standing.indexOf(b);
    // Sıra ilk kesiğin normali boyunca artar; yeni kesiğin normali de aynı yana baksın.
    const s = Math.cos(angle - first) < 0 ? -1 : 1;
    const nx = -Math.sin(angle) * s, nz = Math.cos(angle) * s;
    this.drop(b.mesh);
    const [far, near] = s > 0 ? halves : [halves[1], halves[0]];
    this.standing.splice(i, 1, ...[near, far].map((piece) => {
      const mesh = this.mesh(piece, FINE);
      mesh.position.copy(this.place(piece, b.off));
      return { piece, mesh, off: b.off, worn: 0 };
    }));
    this.standing.forEach((o, k) => {
      const d = (k <= i ? -GAP : GAP) / 2;
      o.off = { x: o.off.x + nx * d, z: o.off.z + nz * d };
      const { x, z } = o.mesh.position, to = this.place(o.piece, o.off);
      this.tween(0.14, 0, (t) => {
        o.mesh.position.x = x + (to.x - x) * ease(t);
        o.mesh.position.z = z + (to.z - z) * ease(t);
      });
    });
    if (!this.d.save.logs && this.standing.length === 2) this.d.ui.say(lang('Şimdi kütüğü çevir, çapraz vur. Parçalar düşer.', 'Now turn the log and strike across. The pieces will fall.'), 6);
  }

  /** İkinci eksen: iki yarı da altlıktan düşer. */
  private fell(b: Standing, halves: [Piece, Piece], angle: number, power: number) {
    const { save, env } = this.d;
    this.drop(b.mesh);
    this.standing.splice(this.standing.indexOf(b), 1);
    // Komşulara çarpmadan, ilk kesik boyunca dışarı
    const first = b.piece.path[2], s = Math.sin(first - angle) > 0 ? 1 : -1;
    halves.forEach((piece, i) => {
      // Kıymık kadar parça odun sayılmaz, yonga olur.
      if (area(piece.poly) < SLIVER * Math.PI * piece.tree.radius ** 2) return;
      const d = i ? -s : s;
      this.judge(piece, this.launch(piece, b.off, Math.cos(first) * d, Math.sin(first) * d, power));
    });
    if (this.standing.length) return;
    this.waited = 0;
    this.finished = true;
    save.logs++;
    if (this.best) {
      save.shapes.count++;
      save.shapes.sum += this.best.accuracy;
    }
    env.setDust(save.logs / 25);
    store(save);
  }

  /** Düşen odunun kesitini puanlar, rekorsa parlatır. */
  private judge(piece: Piece, mesh: Mesh) {
    const { ui, save } = this.d, m = matchShape(piece), old = save.shapes.best[m.shape];
    if (!this.best || m.accuracy > this.best.accuracy) this.best = m;
    if (old && m.accuracy <= old.accuracy) return;
    save.shapes.best[m.shape] = { accuracy: m.accuracy, seed: piece.tree.seed, path: piece.path };
    this.glow.show(piece.poly, piece.tree.height / 2 + 0.003, mesh);
    ui.badge(`New Best ${m.shape}: ${percent(m.accuracy)}`);
  }

  private impact(at: Vector3, stuck: boolean) {
    this.d.rig.hit(stuck ? 0.6 : 1);
    navigator.vibrate?.(stuck ? 30 : 15);
    this.d.chips.emit(at, stuck ? 8 : 18);
    this.run.hits++;
  }

  /** Her kesik geçmişten bir yıl açar; doğum yılının halkası ilk kesikte boyanır. */
  private tell() {
    const { tree } = this.log;
    if (tree.born) this.d.atlas.mark(tree, tree.born);
    this.d.ui.reveal();
  }

  private place(piece: Piece, off: P): Vector3 {
    const c = centroid(piece.poly);
    return new Vector3(c.x + off.x, STAND_Y + piece.tree.height / 2, c.z + off.z);
  }

  private launch(piece: Piece, off: P, nx: number, nz: number, power: number): Mesh {
    const mesh = this.mesh(piece, { rows: 6, step: 0.02 });
    mesh.position.copy(this.place(piece, off));
    const c = centroid(piece.poly), h = (piece.span[1] - piece.span[0]) / 2;
    const every = Math.ceil(piece.poly.length / 8);
    const pts: V3[] = [];
    piece.poly.forEach((p, i) => {
      const corner = piece.edges[i] !== piece.edges[(i + piece.edges.length - 1) % piece.edges.length];
      if (corner || i % every === 0) pts.push([p.x - c.x, -h, p.z - c.z], [p.x - c.x, h, p.z - c.z]);
    });
    const body = makeBody(pts, mesh.position.toArray() as V3, [0, 0, 0, 1]);
    const v = (1.15 + Math.random() * 0.4) * power, side = (Math.random() - 0.5) * 0.2;
    body.vel = [nx * v - nz * side, 1.1 + Math.random() * 0.4, nz * v + nx * side];
    const w = 4 + Math.random() * 3;
    body.spin = [nz * w, (Math.random() - 0.5) * 3, -nx * w];
    let quiet = 0;
    body.onHit = (speed) => {
      const now = performance.now();
      if (now - quiet > 70) this.d.audio.knock(speed);
      quiet = now;
    };
    this.world.bodies.push(body);
    this.loose.push({ piece, mesh, body });
    return mesh;
  }

  // --- İstif ---

  private gather() {
    const { save, audio, fire, ui } = this.d;
    this.between = true;
    let full = false;
    this.glow.hide();
    ui.badge('');
    const items = this.loose.splice(0);
    this.world.bodies = [];
    items.forEach((l, i) => {
      const slot = full ? null : this.stack.place(frontOutline(l.piece));
      const pos = l.mesh.position, quat = l.mesh.quaternion;
      const delay = i * 0.11;
      if (!slot) {
        full = true;
        this.fly(l.mesh, pos.clone(), quat.clone(), FIRE.clone().setY(0.2), quat.clone(), 0.6, 0.6, delay, () => {
          this.drop(l.mesh);
          fire.feed();
          audio.flare();
        });
        return;
      }
      const saved: SavedPiece = { seed: l.piece.tree.seed, path: l.piece.path, slot, depth: (Math.random() - 0.5) * 0.035 };
      save.pile.push(saved);
      const to = slotPose(slot, saved.depth);
      this.flying++;
      this.fly(l.mesh, pos.clone(), quat.clone(), to.pos, to.quat, 0.55, 0.55, delay, () => {
        this.flying--;
        this.d.pile.push(l.mesh.geometry, to.pos, to.quat);
        this.drop(l.mesh);
        audio.knock(2 + Math.random() * 2);
        this.report();
      });
    });
    save.phase += 0.045;
    store(save);
    this.tween(0.01, items.length * 0.11 + 0.25, () => {}, () => {
      if (full) ui.curtain(lang('Kışlık odun tamam.', 'Your winter wood is ready.'), () => this.newWinter());
      else this.newLog();
    });
  }

  private newWinter() {
    const { save, pile, fire } = this.d;
    save.pile = [];
    save.winters++;
    save.phase = Math.ceil(save.phase) + 0.14;
    this.phase = save.phase;
    this.stack.clear();
    pile.clear();
    fire.heat = 0.75;
    this.report();
    store(save);
    this.newLog();
  }

  private shelve(piece: Piece, s: SavedPiece) {
    this.stack.add(frontOutline(piece), s.slot);
    const to = slotPose(s.slot, s.depth);
    if (piece.tree.born) this.d.atlas.mark(piece.tree, piece.tree.born);
    this.d.pile.push(woodGeometry(piece, this.d.atlas.row(piece.tree), COARSE), to.pos, to.quat);
  }

  private report() { this.d.ui.progress(this.stack.fill / 0.88, this.d.save.pile.length); }

  // --- Ortak ---

  private score() {
    const { log: o, run } = this;
    this.d.ui.task(
      o.kind === 'daily' ? lang(`Günün kütüğü: ${run.hits} vuruş, ${run.clean} temiz, usta ${MASTER}`, `Daily log: ${run.hits} strikes, ${run.clean} clean, master ${MASTER}`)
      : o.kind === 'gift' ? lang('Sana bir kütük gönderildi. Yar, gör.', 'Someone sent you a log. Split it to see why.')
      : o.kind === 'year' ? lang(`${o.tree.born} yılında yaşayan bir ağaç`, `A tree that was alive in ${o.tree.born}`)
      : '',
    );
  }

  private newLog(order?: Order) {
    const { save, ui, audio, rig, env } = this.d;
    this.between = false;
    if (this.finished) {
      this.finished = false;
      const done = this.log, run = this.run;
      this.tween(0.01, 0.7, () => {}, () => this.onDone(done, run));
    }
    this.log = order ?? this.queued ?? { kind: 'free', tree: makeTree(save.base + save.logs) };
    if (!order) this.queued = null;
    this.run = { hits: 0, clean: 0 };
    this.score();
    env.setDust(save.logs / 25);
    const { tree } = this.log;
    const piece = wholeLog(tree);
    const mesh = this.mesh(piece, FINE);
    const y = STAND_Y + tree.height / 2;
    mesh.position.set(0, y + 0.5, 0);
    this.standing = [{ piece, mesh, off: { x: 0, z: 0 }, worn: 0 }];
    this.best = null;
    ui.begin(tree, this.log.kind === 'gift' ? this.log.note : '');
    this.tween(0.3, 0, (k) => { mesh.position.y = y + 0.5 * (1 - k * k); }, () => {
      audio.knock(3.5);
      rig.hit(0.25);
    });
  }

  private mesh(piece: Piece, detail: Detail): Mesh {
    const geo: Geo = woodGeometry(piece, this.d.atlas.row(piece.tree), detail);
    const m = new Mesh(geo, this.d.wood);
    m.castShadow = m.receiveShadow = true;
    this.d.scene.add(m);
    return m;
  }

  private drop(m: Mesh) {
    this.d.scene.remove(m);
    m.geometry.dispose();
  }

  private tween(dur: number, delay: number, step: (k: number) => void, end?: () => void) {
    this.tweens.push({ t: 0, dur, delay, step, end });
  }

  private fly(m: Mesh, p0: Vector3, q0: Quaternion, p1: Vector3, q1: Quaternion, dur: number, arc: number, delay: number, end: () => void) {
    this.tween(dur, delay, (k) => {
      const e = ease(k);
      m.position.lerpVectors(p0, p1, e);
      m.position.y += arc * 4 * k * (1 - k);
      m.quaternion.slerpQuaternions(q0, q1, e);
    }, end);
  }

  /** Fare kütüğün üstündeyken baltanın geleceği çizgiyi gösterir. */
  private aim() {
    const h = this.d.rig.hover;
    this.guide.visible = false;
    if (!h || this.d.axe.visible) return;
    const hit = this.pick(h.x, h.y);
    document.body.classList.toggle('aim', !!hit);
    if (!hit) return;
    const plan = this.plan(hit.target, hit.at);
    if (!plan) return;
    const { cut } = plan, { off, piece } = hit.target, c = centroid(piece.poly);
    const w = 0.0022;
    const nx = -Math.sin(plan.strike.angle) * w, nz = Math.cos(plan.strike.angle) * w;
    const y = STAND_Y + this.log.tree.height + 0.002;
    const p = this.guide.geometry.attributes.position as BufferAttribute;
    [[cut.a, 1], [cut.a, -1], [cut.b, 1], [cut.b, -1]].forEach(([q, s], i) => {
      p.setXYZ(i, c.x + off.x + ((q as P).x - c.x) * 0.975 + nx * (s as number), y, c.z + off.z + ((q as P).z - c.z) * 0.975 + nz * (s as number));
    });
    p.needsUpdate = true;
    this.guide.visible = true;
  }
}
