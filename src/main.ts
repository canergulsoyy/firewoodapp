import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-ext-500.css';
import '@fontsource/alegreya-sans/latin-800.css';
import '@fontsource/alegreya-sans/latin-ext-800.css';
import './style.css';
import { AgXToneMapping, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import { Audio } from './audio';
import { Focus } from './focus';
import { Game } from './game';
import { Modes } from './modes';
import { Axe } from './render/axe';
import { CameraRig } from './render/camera';
import { Chips } from './render/chips';
import { Environment, FIRE } from './render/environment';
import { Fire } from './render/fire';
import { Pile } from './render/pile';
import { Preview } from './render/preview';
import { noiseTexture, TreeAtlas } from './render/textures';
import { woodMaterial } from './render/woodMaterial';
import { lang } from './lang';
import { load, store } from './save';
import { count } from './stats';
import { UI } from './ui';

async function start() {
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const save = load();
  const scene = new Scene();
  const noise = noiseTexture();
  const atlas = new TreeAtlas();
  const wood = woodMaterial(noise, atlas);
  const env = new Environment(scene, wood, atlas, noise);
  const fire = new Fire(renderer, scene, FIRE, noise, atlas);
  const audio = new Audio(save.muted);
  const ui = new UI();
  const rig = new CameraRig(canvas, (x, y) => { if (!focus.active) game.tap(x, y); });
  const axe = new Axe(scene), chips = new Chips(scene);
  const game = new Game({ scene, wood, atlas, rig, env, fire, axe, chips, pile: new Pile(scene, wood), audio, ui, save });

  const focus = new Focus({ game, rig, fire, audio, ui, save });

  // Kare hızı düşerse çözünürlük kademeli iner.
  let ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3.2e6 / (innerWidth * innerHeight)));
  const resize = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    rig.resize(innerWidth, innerHeight);
  };
  addEventListener('resize', resize);
  resize();

  addEventListener('pointerdown', () => audio.unlock());
  ui.muted(save.muted);
  ui.sound.onclick = () => {
    save.muted = !save.muted;
    audio.setMuted(save.muted);
    ui.muted(save.muted);
    store(save);
  };
  ui.feed.onclick = () => game.feed();
  // Düğme yalnızca pomodoro sayfasında var; orada ateş hep odunsuz yanar.
  const ignite = document.getElementById('ignite');
  ignite?.addEventListener('click', () => focus.start(true));
  document.getElementById('focus')!.onclick = () => focus.start(ignite ? true : undefined);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') rig.nudge(-1.2);
    else if (e.key === 'ArrowRight') rig.nudge(1.2);
    else if (e.key === ' ' && !e.repeat && !focus.active) game.strikeCenter();
    else return;
    audio.unlock();
    e.preventDefault();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Shader'lar perde arkasında derlenir; ilk vuruşta takılma olmaz.
  axe.warm(true);
  await renderer.compileAsync(scene, rig.camera);
  renderer.shadowMap.needsUpdate = env.sun.shadow.needsUpdate = fire.light.shadow.needsUpdate = true;
  renderer.render(scene, rig.camera);
  axe.warm(false);
  new Modes(game, ui, save, new Preview(renderer, scene, wood, atlas));
  document.getElementById('curtain')!.classList.remove('on');

  let last = performance.now(), time = 0, slow = 0, frames = 0, shadows = 3, tick = 0;
  const frame = (now: number) => {
    // Odak ateşi uzun sürer; yarı kare hızı pili ve fanı korur.
    if (focus.resting && now - last < 30) return;
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, raw);
    last = now;
    time += dt;
    game.update(dt);
    axe.update(dt);
    chips.update(dt);
    env.tick(time);
    rig.update(dt, time);
    fire.update(dt, time, rig.camera.position, env.night);
    audio.fire(fire.heat);
    if (game.moving) shadows = 2;
    if (focus.active && !focus.resting && shadows === 0 && tick++ % 3 === 0) {
      // Alev oynadıkça ağaçlardaki gölgeler de oynar
      renderer.shadowMap.needsUpdate = fire.light.shadow.needsUpdate = true;
    }
    if (shadows > 0) {
      renderer.shadowMap.needsUpdate = env.sun.shadow.needsUpdate = true;
      // Ateşin gölgesi altı yüz çizer; hareket sürerken üç karede bir yeter.
      fire.light.shadow.needsUpdate = --shadows === 0 || tick++ % 3 === 0;
    }
    renderer.render(scene, rig.camera);

    if (!focus.resting && raw < 0.25 && ++frames > 30) slow += raw > 0.021 ? 1 : -0.5;
    slow = Math.max(0, slow);
    if (slow > 45 && ratio > 0.75) {
      ratio = Math.max(0.75, ratio * 0.82);
      slow = frames = 0;
      resize();
    }
  };
  renderer.setAnimationLoop(frame);
  document.addEventListener('visibilitychange', () => {
    audio.pause(document.hidden && !focus.active);
    last = performance.now();
    renderer.setAnimationLoop(document.hidden ? null : frame);
  });

  if (import.meta.env.DEV) Object.assign(window, { koragac: { focus, game, save, renderer, rig, fire, env, get ratio() { return ratio; } } });
}

count();
start().catch((e) => {
  console.error(e);
  const c = document.getElementById('curtain')!;
  c.textContent = lang('Sahne açılamadı. Tarayıcında WebGL 2 kapalı olabilir.', 'The scene could not open. WebGL 2 may be turned off in your browser.');
  c.classList.add('on');
});
