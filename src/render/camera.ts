import { PerspectiveCamera } from 'three';
import { clamp, lerp } from '../core/rng';
import { FIRE } from './environment';

/** Altlığın çevresinde dönen kamera. Sürükleme döndürür, kısa dokunuş vuruştur. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 60);
  angle = 0.12;
  private speed = 0;
  /** 0 altlığın, 1 ateşin çevresinde. */
  private seat = 0;
  private sitting = false;
  private glide: number | null = null;
  private before = 0;
  private shake = 0;
  private drag: { id: number; x: number; y: number; moved: boolean; last: number } | null = null;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  hover: { x: number; y: number } | null = null;

  constructor(el: HTMLElement, onTap: (x: number, y: number) => void) {
    el.addEventListener('pointerdown', (e) => {
      if (this.drag) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, last: e.clientX };
      this.speed = 0;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (e.pointerType === 'mouse') this.hover = { x: e.clientX, y: e.clientY };
      if (!d || d.id !== e.pointerId) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
      const dx = d.moved ? e.clientX - d.last : 0;
      d.moved = true;
      d.last = e.clientX;
      this.angle -= dx * 0.005;
      this.speed = -dx * 0.005 * 60;
    });
    const end = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      if (!d.moved && e.type === 'pointerup') onTap(e.clientX, e.clientY);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => { this.hover = null; });
  }

  /** Ateşin başına otur ya da kütüğe dön. */
  sit(on: boolean) {
    if (on) this.before = this.angle;
    const to = on ? 0.95 : this.before;
    this.glide = to + Math.round((this.angle - to) / (Math.PI * 2)) * Math.PI * 2;
    this.sitting = on;
    this.speed = 0;
  }

  nudge(v: number) { this.speed = clamp(this.speed + v, -3, 3); }
  hit(power: number) { if (!this.calm) this.shake = power; }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    // Dar ekranda yatay görüş sabit kalır
    this.camera.fov = w / h > 0.95 ? 40 : clamp((2 * Math.atan(Math.tan(0.33) / (w / h)) * 180) / Math.PI, 40, 62);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, time: number) {
    const pull = Math.min(1, dt * 1.6);
    this.seat += ((this.sitting ? 1 : 0) - this.seat) * pull;
    if (this.drag?.moved) this.glide = null;
    if (this.glide !== null) {
      this.angle += (this.glide - this.angle) * pull;
      if (Math.abs(this.glide - this.angle) < 0.004) this.glide = null;
    }
    if (!this.drag) {
      this.angle += this.speed * dt;
      this.speed *= Math.exp(-dt * 5);
    }
    this.shake = Math.max(0, this.shake - dt * 5);
    const sway = this.calm ? 0 : 1;
    const c = this.camera;
    const s = this.seat, r = lerp(1.66, 1.72, s), x = FIRE.x * s, z = FIRE.z * s;
    c.position.set(x + Math.sin(this.angle) * r, lerp(1.28, 0.62, s) + Math.sin(time * 0.6) * 0.006 * sway, z + Math.cos(this.angle) * r);
    c.lookAt(x, lerp(0.57, 0.36, s), z);
    c.rotateZ(Math.sin(time * 0.43) * 0.003 * sway + Math.sin(time * 70) * this.shake * 0.006);
    c.rotateX(Math.sin(time * 55) * this.shake * 0.008);
  }
}
