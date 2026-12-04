import type { Audio } from './audio';
import type { Game } from './game';
import { lang } from './lang';
import type { CameraRig } from './render/camera';
import type { Fire } from './render/fire';
import { store, type SaveData } from './save';
import type { UI } from './ui';

const MINUTES = 25;
const COST = 4;

/** Odak ateşi: saat duvar saatinden okunur, bu yüzden sekme arkadayken de doğru ilerler. */
export class Focus {
  active = false;
  /** Uzun süre dokunulmadı: yarı kare hızı pili ve fanı korur. */
  get resting() { return this.active && performance.now() - this.touched > 120_000; }
  private touched = performance.now();
  private timer = 0;
  private title = document.title;
  private lock: { release(): Promise<void> } | null = null;

  constructor(private d: { game: Game; rig: CameraRig; fire: Fire; audio: Audio; ui: UI; save: SaveData }) {
    for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, () => {
      this.touched = performance.now();
      document.body.classList.remove('resting');
    }, { passive: true });
    document.getElementById('stop')!.addEventListener('click', () => this.end(false));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.active) { this.tick(); void this.awake(); }
    });
    if (d.save.focusUntil) this.enter(); // sayfa yenilenmiş
  }

  /** Oyuncu ilk ateşini bitirene kadar odun şart değil. */
  start(free = !this.d.save.fires && this.d.save.pile.length < COST) {
    const { game, save, ui, fire, audio } = this.d;
    if (this.active) return;
    if (!free && save.pile.length < COST) {
      ui.say(lang(`Odak ateşi ${COST} odun ister. Önce odun yar.`, `A focus fire needs ${COST} pieces of wood. Chop some first.`));
      return;
    }
    if (!game.settled) {
      ui.say(lang('Odunlar istife girsin, sonra yakalım.', 'Let the wood reach the pile first.'));
      return;
    }
    if (free) {
      for (let i = 0; i < COST; i++) fire.feed();
      audio.flare();
    } else for (let i = 0; i < COST; i++) game.feed(0.6 + i * 0.35);
    save.focusUntil = Date.now() + MINUTES * 60_000;
    store(save);
    this.enter();
  }

  private enter() {
    const { game, rig } = this.d;
    this.active = game.evening = true;
    this.touched = performance.now();
    rig.sit(true);
    document.body.classList.add('focus');
    this.timer = window.setInterval(() => this.tick(), 1000);
    void this.awake();
    this.d.audio.focus(this.d.save.focusUntil, MINUTES);
    this.tick();
  }

  private tick() {
    const left = this.d.save.focusUntil - Date.now();
    if (left <= 0) return this.end(true);
    const s = Math.ceil(left / 1000);
    const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    document.getElementById('clock')!.textContent = text;
    document.title = `${text} ${this.title}`;
    document.querySelector<HTMLElement>('#burn i')!.style.transform = `scaleX(${left / (MINUTES * 60_000)})`;
    document.body.classList.toggle('resting', performance.now() - this.touched > 6000);
    // Son dakikalarda ateş köze döner
    this.d.fire.keep = 0.2 + 0.65 * Math.min(1, left / 240_000);
  }

  private end(done: boolean) {
    const { game, rig, fire, audio, ui, save } = this.d;
    if (!this.active) return;
    clearInterval(this.timer);
    this.active = game.evening = false;
    save.focusUntil = 0;
    audio.focus(0);
    rig.sit(false);
    fire.keep = 0.12;
    document.title = this.title;
    document.body.classList.remove('focus', 'resting');
    void this.lock?.release().catch(() => {});
    this.lock = null;
    if (done) {
      const day = new Date().toDateString();
      save.fires = { day, count: save.fires?.day === day ? save.fires.count + 1 : 1 };
      audio.chime();
      ui.say(lang(`${MINUTES} dakika doldu. Bugün yaktığın ateş: ${save.fires.count}`, `${MINUTES} minutes are up. Fires today: ${save.fires.count}`), 0);
    }
    store(save);
    // Sekme arkadaysa önce bitiş sesi duyulsun
    setTimeout(() => { if (document.hidden && !this.active) audio.pause(true); }, done ? 5000 : 0);
  }

  /** Telefon ekranı kapanmasın; tarayıcı izin vermezse önemli değil. */
  private async awake() {
    try { this.lock = await navigator.wakeLock.request('screen'); } catch { /* desteklenmiyor */ }
  }
}
