import { dailyLog, today } from './core/daily';
import { birthSeed, makeTree, OLDEST } from './core/tree';
import { SHAPES } from './core/shapes';
import { MASTER } from './core/strike';
import { restore, type Game, type Order, type Run } from './game';
import type { Preview } from './render/preview';
import { store, type SaveData } from './save';
import { giftHash, home, readGift, readShapes, shapesHash, type Gift } from './share';
import { percent, yearStory, type UI } from './ui';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const dateName = (day: number) => new Date(day * 864e5).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Günün kütüğü, doğum yılı ve hediye: düğmeler, bağlantılar, sonuç kutusu. */
export class Modes {
  private box = $<HTMLDialogElement>('result');
  private birth = $<HTMLDialogElement>('birthBox');
  private year = $<HTMLInputElement>('birthYear');

  constructor(private game: Game, private ui: UI, private save: SaveData, private preview: Preview) {
    $('shapes').onclick = () => this.showShapes();
    $('shareShapes').onclick = () => this.shareShapes();
    $('daily').onclick = () => this.daily();
    $('birth').onclick = () => {
      this.year.max = String(new Date().getFullYear());
      if (this.save.born) this.year.value = String(this.save.born);
      $('birthError').textContent = '';
      this.birth.showModal();
    };
    $('bring').onclick = () => this.bring();
    this.year.oninput = () => { $('birthError').textContent = ''; };
    this.year.onkeydown = (e) => { if (e.key === 'Enter') this.bring(); };
    $('gift').onclick = () => {
      const year = this.readYear();
      if (!year) return;
      const note = $<HTMLTextAreaElement>('giftNote').value;
      this.birth.close();
      this.show('Hediye kütük hazır', 'Bağlantıyı açan kişi kütüğü yarınca notunu görür. Not bağlantının içindedir.', `Sana ${year} yılından bir kütük: ${home}${giftHash({ year, note })}`);
    };
    for (const d of document.querySelectorAll('dialog')) {
      d.querySelector('.close')!.addEventListener('click', () => d.close());
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    }
    $('copy').onclick = () => this.copy();
    game.onDone = (o, run) => this.done(o, run);
    addEventListener('hashchange', () => this.route());
    this.route();
  }

  private route() {
    const g = readGift(location.hash);
    const rival = readShapes(location.hash);
    if (g) this.grow(g, true);
    else if (rival) this.showShapes(rival);
    else if (location.hash === '#gunun') this.daily();
  }

  private daily() {
    const day = today();
    if (this.save.daily?.day === day) return this.showDaily();
    this.game.order({ kind: 'daily', tree: dailyLog(day), day });
  }

  private readYear(): number | null {
    const y = Number(this.year.value), max = new Date().getFullYear();
    const ok = Number.isInteger(y) && y >= OLDEST && y <= max;
    $('birthError').textContent = ok ? '' : `${OLDEST} ile ${max} arasında bir yıl yaz.`;
    return ok ? y : null;
  }

  private bring() {
    const year = this.readYear();
    if (!year) return;
    this.save.born = year;
    store(this.save);
    this.birth.close();
    this.grow({ year, note: '' }, false);
  }

  private grow(g: Gift, gift: boolean) {
    this.game.order({ kind: gift ? 'gift' : 'year', tree: makeTree(birthSeed(g.year)), note: g.note });
  }

  private done(o: Order, run: Run) {
    if (o.kind === 'daily') {
      this.save.daily = { day: o.day, hits: run.hits, clean: run.clean };
      store(this.save);
      this.showDaily();
    } else if (o.kind !== 'free') {
      const year = o.tree.born!;
      const text = `${year} yılının halkası: ${yearStory(year)} ${home}${giftHash({ year, note: '' })}`;
      if (o.kind === 'gift' && o.note) this.show('Sana bir not var', o.note, text);
      else this.show(`${year} yılının halkası`, yearStory(year), text);
    }
  }

  private showDaily() {
    const r = this.save.daily!;
    const verdict = r.hits <= MASTER ? 'Usta da bu kadar vurdu.' : `Usta ${MASTER} vuruşta yardı.`;
    this.show(`${r.hits} vuruş, ${r.clean} temiz`, `${verdict} Yarın yeni kütük var.`, `Korağaç, ${dateName(r.day)}: ${r.hits} vuruş, ${r.clean} temiz ${home}#gunun`);
  }

  private average() {
    const { sum, count } = this.save.shapes;
    return percent(count ? sum / count : 0);
  }

  private showShapes(rival?: number[]) {
    const { best, count } = this.save.shapes;
    $('average').textContent = count ? `Average Accuracy: ${this.average()}, ${count} kütük` : 'Kütüğü yar. Şekle en çok benzeyen odunların burada durur.';
    $('shareShapes').hidden = !count;
    $('gallery').replaceChildren(...SHAPES.map(({ name }, i) => {
      const item = document.createElement('li'), art = document.createElement('div'), score = document.createElement('b'), label = document.createElement('span');
      const b = best[name], piece = b && restore(b);
      art.className = 'art';
      if (piece) {
        const canvas = document.createElement('canvas');
        this.preview.draw(canvas, piece);
        art.append(canvas);
      } else art.textContent = 'Henüz yok';
      score.textContent = b ? percent(b.accuracy) : '–';
      label.textContent = `Best ${name}`;
      item.append(art, score, label);
      if (rival?.[i]) {
        const r = document.createElement('span');
        r.textContent = `Arkadaşın ${percent(rival[i])}`;
        item.append(r);
      }
      return item;
    }));
    const box = $<HTMLDialogElement>('shapesBox');
    if (!box.open) box.showModal();
  }

  private shareShapes() {
    const { best } = this.save.shapes;
    const mine = SHAPES.filter((s) => best[s.name]).map((s) => `${s.name} ${percent(best[s.name]!.accuracy)}`).join(', ');
    $<HTMLDialogElement>('shapesBox').close();
    this.show('Best Shapes', 'Bağlantıyı açan, puanlarını seninkilerle yan yana görür.', `Korağaç, Best Shapes: ${mine}. Ortalama ${this.average()} ${home}${shapesHash(SHAPES.map((s) => best[s.name]?.accuracy ?? 0))}`);
  }

  private show(title: string, text: string, share: string) {
    $('resultTitle').textContent = title;
    $('resultText').textContent = text;
    $<HTMLTextAreaElement>('shareText').value = share;
    $('copy').textContent = 'Kopyala';
    this.ui.hush();
    if (!this.box.open) this.box.showModal();
  }

  private async copy() {
    const field = $<HTMLTextAreaElement>('shareText');
    try {
      await navigator.clipboard.writeText(field.value);
      $('copy').textContent = 'Kopyalandı';
    } catch {
      field.select(); // pano kapalı: metin seçili kalır
      $('copy').textContent = 'Seçili metni kopyala';
    }
  }
}
