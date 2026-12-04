import { lang } from './lang';
function addPops(d: Float32Array, rate: number) {
  for (let n = (d.length / rate) * 4; n > 0; n--) {
    const at = Math.floor(Math.random() * (d.length - rate * 0.1)), peak = 0.03 + Math.random() ** 4 * 0.3;
    const decay = rate * (0.001 + Math.random() * 0.006), soft = 0.25 + Math.random() * 0.6;
    let low = 0;
    for (let i = 0; i < decay * 7; i++) {
      low += (Math.random() * 2 - 1 - low) * soft;
      d[at + i] += low * peak * Math.exp(-i / decay);
    }
  }
}

/** Kırk saniyelik ateş: derin uğultu ve çıtırtı. */
function hearthWav(): Blob {
  const rate = 22050, n = rate * 40, d = new Float32Array(n), fade = rate;
  let low = 0, deep = 0;
  const hum = Float32Array.from({ length: n + fade }, () => {
    low += (Math.random() * 2 - 1 - low) * 0.11;
    return (deep += (low - deep) * 0.11) * 0.16;
  });
  // Başı sonuyla harmanlanır, döngü dikişi duyulmaz.
  for (let i = 0; i < n; i++) {
    const k = Math.min(1, i / fade);
    d[i] = hum[i] * Math.sqrt(k) + (k < 1 ? hum[n + i] * Math.sqrt(1 - k) : 0);
  }
  addPops(d, rate);
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); word(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  word(36, 'data'); v.setUint32(40, n * 2, true);
  d.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([v], { type: 'audio/wav' });
}

/** Bütün sesler kodla üretilir, ses dosyası yok. */
export class Audio {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private bed!: GainNode;
  private pops!: GainNode;
  /** Bağlamı biz mi durdurduk, telefon mu? */
  private resting = false;
  private hearth: HTMLAudioElement | null = null;
  private burning = false;

  constructor(public muted: boolean) {
    // Bağlamı açmak 80 ms'yi bulur; ilk vuruşta değil, açılış perdesinin arkasında yapılır.
    try { this.build(); } catch { this.ctx = null; /* ses aygıtı yok */ }
  }

  /** Tarayıcı sesi ancak kullanıcı hareketiyle başlatır. */
  unlock() {
    if (this.burning && this.hearth?.paused) void this.hearth.play().catch(() => {});
    this.wake();
  }

  private build() {
    const c = (this.ctx = new AudioContext());
    // Arama, kilit ya da başka uygulama sesi kestiyse geri aç.
    c.onstatechange = () => this.wake();
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 1;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    this.out.connect(comp).connect(c.destination);

    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.bed = this.loop('lowpass', 420, 0.05);
    // Çıtırtı iki döngüdür; sekme arkadayken de kendi kendine çalar.
    this.pops = c.createGain();
    this.pops.connect(this.out);
    for (const seconds of [17, 23]) {
      const s = c.createBufferSource();
      s.buffer = this.crackle(seconds);
      s.loop = true;
      s.connect(this.pops);
      s.start();
    }
    const wind = this.loop('bandpass', 360, 0.022);
    const lfo = c.createOscillator(), depth = c.createGain();
    lfo.frequency.value = 0.07;
    depth.gain.value = 0.014;
    lfo.connect(depth).connect(wind.gain);
    lfo.start();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.hearth) this.hearth.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  private wake() {
    const c = this.ctx;
    if (c && !this.resting && c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => {});
  }

  /**
   * Odak ateşi. Telefonlar kilitlenince Web Audio'yu durdurur ama medya öğesini çalmaya devam eder;
   * bu yüzden çıtırtı kısa bir WAV olarak üretilip öyle çalınır. until: bitiş anı, 0 ise söndür.
   */
  focus(until: number, minutes = 25) {
    const session = navigator.mediaSession;
    this.burning = until > 0;
    if (!until) {
      this.hearth?.pause();
      if (session) { session.metadata = null; session.playbackState = 'none'; }
      return;
    }
    if (!this.hearth) {
      this.hearth = new window.Audio(URL.createObjectURL(hearthWav()));
      this.hearth.loop = true;
      this.hearth.onplay = this.hearth.onpause = () => {
        if (session) session.playbackState = this.burning ? (this.hearth!.paused ? 'paused' : 'playing') : 'none';
      };
    }
    this.hearth.muted = this.muted;
    void this.hearth.play().catch(() => {}); // izin yoksa ilk dokunuşta başlar
    if (!session) return;
    session.metadata = new MediaMetadata({ title: lang('Odak ateşi', 'Focus fire'), artist: 'Korağaç' });
    session.setActionHandler('play', () => { void this.hearth!.play().catch(() => {}); this.wake(); });
    session.setActionHandler('pause', () => this.hearth!.pause());
    const whole = minutes * 60;
    try { session.setPositionState({ duration: whole, position: Math.min(whole, Math.max(0, whole - (until - Date.now()) / 1000)) }); } catch { /* desteklenmiyor */ }
  }

  pause(hidden: boolean) {
    this.resting = hidden;
    if (hidden) void this.ctx?.suspend();
    else this.wake();
  }

  split(clean: boolean) {
    this.sweep(150, 52, 0.13, 0.7);
    this.burst('bandpass', 1500, 0.05, 0.55);
    this.wood(230 + Math.random() * 60, 0.3, 0.1);
    const cracks = clean ? 4 : 8;
    for (let i = 0; i < cracks; i++) {
      const delay = 0.008 + i * (clean ? 0.007 : 0.015) * (0.6 + Math.random());
      this.burst('highpass', 1800 + Math.random() * 2600, 0.012, 0.35 * Math.random() + 0.1, delay);
    }
  }

  stuck() {
    this.sweep(120, 70, 0.16, 0.8);
    this.wood(165, 0.4, 0.14);
    this.burst('lowpass', 700, 0.05, 0.5);
  }

  knock(force: number) {
    const v = Math.min(1, force / 4);
    this.wood(300 + Math.random() * 240, 0.12 + v * 0.3, 0.05 + v * 0.03);
    this.burst('bandpass', 900, 0.015, 0.1 + v * 0.2);
  }

  flare() {
    this.burst('lowpass', 900, 0.7, 0.3);
    for (let i = 0; i < 7; i++) this.burst('highpass', 2000, 0.008, 0.16, Math.random() * 0.6);
  }

  fire(heat: number) {
    const c = this.ctx;
    if (!c) return;
    const on = this.burning && this.hearth && !this.hearth.paused ? 0 : 1;
    this.bed.gain.setTargetAtTime(on * (0.02 + heat * 0.06), c.currentTime, 0.4);
    this.pops.gain.setTargetAtTime(on * (0.25 + heat * 0.75), c.currentTime, 0.4);
  }

  /** Süre doldu: üç tahta tınısı. */
  chime() {
    this.wake();
    [262, 330, 392].forEach((f, i) => setTimeout(() => this.wood(f, 0.3, 1.6), 150 + i * 420));
  }

  private crackle(seconds: number): AudioBuffer {
    const c = this.ctx!, b = c.createBuffer(1, seconds * c.sampleRate, c.sampleRate);
    addPops(b.getChannelData(0), c.sampleRate);
    return b;
  }

  private loop(type: BiquadFilterType, freq: number, gain: number): GainNode {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = type;
    f.frequency.value = freq;
    g.gain.value = gain;
    s.connect(f).connect(g).connect(this.out);
    s.start();
    return g;
  }

  /** Bağlam dururken zamanlanan sesler açılınca hep birden çalar; onları atla. */
  private get live() { return this.ctx?.state === 'running'; }

  private env(peak: number, decay: number, delay: number): { g: GainNode; t: number } {
    const g = this.ctx!.createGain(), t = this.ctx!.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.0015 + decay);
    g.connect(this.out);
    return { g, t };
  }

  private burst(type: BiquadFilterType, freq: number, decay: number, peak: number, delay = 0) {
    if (!this.live) return;
    const { g, t } = this.env(peak, decay * 2.5, delay);
    const s = this.ctx!.createBufferSource(), f = this.ctx!.createBiquadFilter();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    s.connect(f).connect(g);
    s.start(t, Math.random() * 2);
    s.stop(t + decay * 2.5 + 0.02);
  }

  private sweep(from: number, to: number, decay: number, peak: number) {
    if (!this.live) return;
    const { g, t } = this.env(peak, decay, 0);
    const o = this.ctx!.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + decay);
    o.connect(g);
    o.start(t);
    o.stop(t + decay + 0.02);
  }

  /** Odunun tınısı: serbest çubuğun ilk üç titreşim kipi. */
  private wood(base: number, peak: number, decay: number) {
    if (!this.live) return;
    [1, 2.76, 5.4].forEach((k, i) => {
      const { g, t } = this.env(peak / (1 + i * 1.3), decay / (1 + i * 0.7), 0);
      const o = this.ctx!.createOscillator();
      o.frequency.value = base * k;
      o.connect(g);
      o.start(t);
      o.stop(t + decay + 0.05);
    });
  }
}
