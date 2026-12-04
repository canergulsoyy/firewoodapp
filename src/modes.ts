import { dailyLog, today } from './core/daily';
import { birthSeed, makeTree, OLDEST } from './core/tree';
import { SHAPES } from './core/shapes';
import { MASTER } from './core/strike';
import { restore, type Game, type Order, type Run } from './game';
import type { Preview } from './render/preview';
import { lang } from './lang';
import { store, type SaveData } from './save';
import { giftHash, home, readGift, readShapes, shapesHash, type Gift } from './share';
import { percent, yearStory, type UI } from './ui';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const dateName = (day: number) => new Date(day * 864e5).toLocaleDateString(lang('tr-TR', 'en-US'), { day: 'numeric', month: 'long', timeZone: 'UTC' });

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
      this.show(lang('Hediye kütük hazır', 'Your gift log is ready'), lang('Bağlantıyı açan kişi kütüğü yarınca notunu görür. Not bağlantının içindedir.', 'Whoever opens the link sees your note after splitting the log. The note is inside the link.'), `${lang(`Sana ${year} yılından bir kütük:`, `A log from ${year} for you:`)} ${home}${giftHash({ year, note })}`);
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
    $('birthError').textContent = ok ? '' : lang(`${OLDEST} ile ${max} arasında bir yıl yaz.`, `Enter a year between ${OLDEST} and ${max}.`);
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
      const title = lang(`${year} yılının halkası`, `The ring of ${year}`), text = `${title}: ${yearStory(year)} ${home}${giftHash({ year, note: '' })}`;
      if (o.kind === 'gift' && o.note) this.show(lang('Sana bir not var', 'You have a note'), o.note, text);
      else this.show(title, yearStory(year), text);
    }
  }

  private showDaily() {
    const r = this.save.daily!;
    const verdict = r.hits <= MASTER ? lang('Usta da bu kadar vurdu.', 'You matched the master.') : lang(`Usta ${MASTER} vuruşta yardı.`, `The master needed ${MASTER} strikes.`);
    const score = lang(`${r.hits} vuruş, ${r.clean} temiz`, `${r.hits} strikes, ${r.clean} clean`);
    this.show(score, `${verdict} ${lang('Yarın yeni kütük var.', 'A new log arrives tomorrow.')}`, `Korağaç, ${dateName(r.day)}: ${score} ${home}#gunun`);
  }

  private average() {
    const { sum, count } = this.save.shapes;
    return percent(count ? sum / count : 0);
  }

  private showShapes(rival?: number[]) {
    const { best, count } = this.save.shapes;
    $('average').textContent = count ? `Average Accuracy: ${this.average()}, ${lang(`${count} kütük`, `logs: ${count}`)}` : lang('Kütüğü yar. Şekle en çok benzeyen odunların burada durur.', 'Split a log. The pieces closest to each shape are kept here.');
    $('shareShapes').hidden = !count;
    $('gallery').replaceChildren(...SHAPES.map(({ name }, i) => {
      const item = document.createElement('li'), art = document.createElement('div'), score = document.createElement('b'), label = document.createElement('span');
      const b = best[name], piece = b && restore(b);
      art.className = 'art';
      if (piece) {
        const canvas = document.createElement('canvas');
        this.preview.draw(canvas, piece);
        art.append(canvas);
      } else art.textContent = lang('Henüz yok', 'None yet');
      score.textContent = b ? percent(b.accuracy) : '–';
      label.textContent = `Best ${name}`;
      item.append(art, score, label);
      if (rival?.[i]) {
        const r = document.createElement('span');
        r.textContent = lang(`Arkadaşın ${percent(rival[i])}`, `Friend ${percent(rival[i])}`);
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
    this.show('Best Shapes', lang('Bağlantıyı açan, puanlarını seninkilerle yan yana görür.', 'Whoever opens the link sees their scores next to yours.'), `Korağaç, Best Shapes: ${mine}. ${lang('Ortalama', 'Average')} ${this.average()} ${home}${shapesHash(SHAPES.map((s) => best[s.name]?.accuracy ?? 0))}`);
  }

  private show(title: string, text: string, share: string) {
    $('resultTitle').textContent = title;
    $('resultText').textContent = text;
    $<HTMLTextAreaElement>('shareText').value = share;
    $('copy').textContent = lang('Kopyala', 'Copy');
    this.ui.hush();
    if (!this.box.open) this.box.showModal();
  }

  private async copy() {
    const field = $<HTMLTextAreaElement>('shareText');
    try {
      await navigator.clipboard.writeText(field.value);
      $('copy').textContent = lang('Kopyalandı', 'Copied');
    } catch {
      field.select(); // pano kapalı: metin seçili kalır
      $('copy').textContent = lang('Seçili metni kopyala', 'Copy the selected text');
    }
  }
}
