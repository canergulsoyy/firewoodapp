import { rainfall } from './core/climate';
import { lang } from './lang';
import { SPECIES, type EventKind, type Tree, type TreeEvent } from './core/tree';

const STORY: Record<Exclude<EventKind, 'born' | 'drought' | 'rain'>, string> = {
  sprout: lang('Filizlendi.', 'It sprouted.'),
  fire: lang('Örtü yangını. Ağaç yarasını kapatıp büyümüş.', 'A ground fire. The tree sealed its wound and kept growing.'),
  frost: lang('Geç don. Yapraklar yanınca büyüme durmuş.', 'A late frost. It killed the leaves and growth stopped.'),
  light: lang('Komşu ağaç devrildi. Işık açılınca halkalar genişlemiş.', 'A neighboring tree fell. With more light, the rings grew wider.'),
  shade: lang('Komşu ağaç gölge yaptı. Halkalar daralmış.', 'A neighboring tree cast shade. The rings grew narrower.'),
  felled: lang('Kesildi.', 'Felled.'),
};

/** Yılın gerçek yağışından okunan hikâye. */
export function yearStory(year: number): string {
  const p = rainfall(year);
  if (p === null) return lang('O yılın yağış verisi yok, halkayı ağaç anlatıyor.', 'There is no rainfall data for that year, only the ring itself.');
  if (Math.abs(p) < 10) return lang('Yağış ortalamaya yakındı. Sakin bir büyüme yılı.', 'Rainfall was close to average. A quiet year of growth.');
  return p < 0 ? lang(`Yağış ortalamanın %${-p} altındaydı. Kurak mevsim halkayı inceltti.`, `Rainfall was ${-p}% below average. The dry season left a thin ring.`) : lang(`Yağış ortalamanın %${p} üstündeydi. Yağmur halkayı genişletti.`, `Rainfall was ${p}% above average. The rain left a wide ring.`);
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export const percent = (n: number) => lang(`%${n.toFixed(1)}`, `${n.toFixed(1)}%`);

export class UI {
  private core = $('core');
  private canvas = $<HTMLCanvasElement>('rings');
  private mark = $('mark');
  private note = $('note');
  private noteTimer = 0;
  private label = $('badge');
  private tree: Tree | null = null;
  private queue: TreeEvent[] = [];
  private letter = '';
  readonly feed = $<HTMLButtonElement>('feed');
  readonly sound = $<HTMLButtonElement>('sound');

  constructor() {
    new ResizeObserver(() => this.draw()).observe(this.canvas);
  }

  /** Yeni kütük: geçmişi yarılana kadar kapalı. */
  begin(tree: Tree, letter: string) {
    this.letter = letter;
    this.tree = tree;
    const inner = tree.events.filter((e) => e.kind !== 'sprout' && e.kind !== 'felled' && e.year !== tree.born);
    this.queue = [...inner, tree.events[tree.events.length - 1]];
    if (tree.born) this.queue.unshift({ year: tree.born, kind: 'born' });
    this.core.classList.remove('open');
  }

  /** Her yarık geçmişten bir yıl daha okutur. */
  reveal() {
    const t = this.tree, e = this.queue.shift();
    if (!t || !e) return;
    if (!this.core.classList.contains('open')) {
      this.draw();
      $('species').textContent = lang(`${SPECIES[t.species]}, ${t.rings.length} yaşında`, `${['Black pine', 'Oak', 'Beech', 'Birch'][t.species]}, ${t.rings.length} years old`);
      $('from').textContent = String(t.firstYear);
      $('to').textContent = String(t.lastYear);
      $('letter').textContent = this.letter;
      this.core.classList.add('open');
    }
    const i = e.year - t.firstYear;
    const mid = ((i ? t.rings[i - 1] : 0) + t.rings[i]) / 2;
    this.mark.style.left = `${mid * 100}%`;
    $('year').textContent = String(e.year);
    $('story').textContent = e.kind === 'born' || e.kind === 'drought' || e.kind === 'rain' ? yearStory(e.year) : STORY[e.kind];
    this.mark.classList.toggle('born', e.year === t.born);
  }

  say(text: string, seconds = 3.5) {
    this.note.textContent = text;
    this.note.classList.add('on');
    clearTimeout(this.noteTimer);
    if (seconds) this.noteTimer = window.setTimeout(() => this.note.classList.remove('on'), seconds * 1000);
  }

  task(text: string) { $('task').textContent = text; }

  badge(text: string) { this.label.textContent = text; }

  /** Etiketi kesitin üstünde tutar; p ekran koordinatıdır (-1..1). */
  badgeAt(p: { x: number; y: number }) {
    const half = this.label.offsetWidth / 2 + 12;
    const x = Math.min(innerWidth - half, Math.max(half, ((p.x + 1) / 2) * innerWidth));
    this.label.style.transform = `translate(${x}px, ${((1 - p.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
  }

  hush() { this.note.classList.remove('on'); }

  progress(fill: number, pieces: number) {
    $('fill').style.transform = `scaleX(${Math.min(1, fill)})`;
    $('count').textContent = pieces ? lang(`${pieces} odun`, String(pieces)) : lang('boş', 'empty');
    this.feed.disabled = pieces === 0;
  }

  muted(m: boolean) {
    this.sound.textContent = m ? lang('Sesi aç', 'Unmute') : lang('Sesi kapat', 'Mute');
  }

  curtain(text: string, middle: () => void) {
    const c = $('curtain');
    c.textContent = text;
    c.classList.add('on');
    setTimeout(middle, 1200);
    setTimeout(() => c.classList.remove('on'), 3000);
  }

  /** Özden kabuğa gerçek halka verisi. */
  private draw() {
    const t = this.tree;
    const w = Math.round(this.canvas.clientWidth * devicePixelRatio), h = Math.round(this.canvas.clientHeight * devicePixelRatio);
    if (!t || !w || !h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    const g = this.canvas.getContext('2d')!;
    const [early, late] = [['#e2bd85', '#8a4f24'], ['#d3b07c', '#70502e'], ['#e6c39c', '#a06f4a'], ['#ecd8b2', '#b08c5c']][t.species];
    const burnt = t.events.find((e) => e.kind === 'fire')?.year;
    let x0 = 0;
    t.rings.forEach((r, i) => {
      const x1 = r * w;
      const grad = g.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, early);
      grad.addColorStop(0.45, early);
      grad.addColorStop(1, burnt === t.firstYear + i ? '#150d08' : late);
      g.fillStyle = grad;
      g.fillRect(x0, 0, x1 - x0 + 1, h);
      x0 = x1;
    });
    const round = g.createLinearGradient(0, 0, 0, h);
    round.addColorStop(0, 'rgba(20,10,4,.45)');
    round.addColorStop(0.3, 'rgba(255,240,215,.14)');
    round.addColorStop(0.65, 'rgba(20,10,4,0)');
    round.addColorStop(1, 'rgba(20,10,4,.6)');
    g.fillStyle = round;
    g.fillRect(0, 0, w, h);
  }
}
