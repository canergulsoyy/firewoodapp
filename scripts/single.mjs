// Oyunu tek HTML dosyasına paketler: dist-single/index.html
import { mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

// Paylaşılan bağlantılar bu adrese gider. Başka yere koyarken: node scripts/single.mjs https://adres/
process.env.VITE_SHARE_URL ??= process.argv[2] ?? 'https://claude.ai/artifact/MvDvjz66gTvZc2XvbpdeAq';
process.env.VITE_STATS = ''; // sayaç yalnızca kendi sunucumuzda var

const out = await build({ logLevel: 'warn', build: { write: false, assetsInlineLimit: 1e6, modulePreload: false } });
const files = (Array.isArray(out) ? out[0] : out).output;
const text = (end) => {
  const f = files.find((x) => x.fileName.endsWith(end));
  return String(f.code ?? f.source);
};

// Eski woff kopyaları gereksiz; her tarayıcı woff2 açar.
const css = text('.css').replace(/,\s*url\([^)]*\)\s*format\(["']?woff["']?\)/g, '');
const js = text('.js').replaceAll('</script', '<\\/script');
const html = text('index.html')
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
  .replace(/<script type="module"[^>]*><\/script>/, () => `<script type="module">${js}</script>`);

if (/(src|href)="\.\/assets/.test(html)) throw new Error('Satır içine alınmamış dosya kaldı');
mkdirSync('dist-single', { recursive: true });
writeFileSync('dist-single/index.html', html);
console.log(`dist-single/index.html ${(html.length / 1024).toFixed(0)} KB`);
