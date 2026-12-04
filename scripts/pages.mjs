// index.html şablonundan sayfaları üretir. Şablondaki [[Türkçe|English]] sayfanın diline göre seçilir.
import { readFileSync } from 'node:fs';

const SITE = 'https://firewood.com.tr/';

// Anahtar, sayfanın adresidir. Metinler pages/ klasöründe.
export const PAGES = {
  '': {
    lang: 'tr', text: 'tr',
    title: 'Korağaç: Odun Yarma Oyunu ve 25 Dakikalık Odak Ateşi',
    description: 'Toplantı ya da ders arasında odun yararak stres at, sonra 25 dakikalık odak ateşini yak. Korağaç tarayıcıda açılan ücretsiz bir oyundur, üyelik istemez.',
  },
  'en/': {
    lang: 'en', text: 'en',
    title: 'Korağaç: Wood Chopping Game & 25-Minute Focus Timer',
    description: 'Take a short break and chop wood in your browser, then light a 25-minute focus fire and get back to work. Korağaç is free, with no download and no sign-up.',
  },
  'pomodoro/': {
    lang: 'tr', text: 'pomodoro',
    title: 'Ateş Sesli Pomodoro: 25 Dakikalık Odak Ateşi | Korağaç',
    description: 'Ateşi yak, 25 dakika çıtırtı eşliğinde çalış, süre dolunca sesi duy. Molada odun yar. Üyelik istemeyen, tarayıcıda açılan ücretsiz pomodoro zamanlayıcı.',
  },
};

const attr = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

function head(path) {
  const { lang, title, description } = PAGES[path], url = SITE + path, image = SITE + 'og.jpg';
  const game = {
    '@context': 'https://schema.org',
    '@type': ['VideoGame', 'WebApplication'],
    '@id': SITE + '#oyun',
    name: 'Korağaç', url, image, description,
    inLanguage: lang,
    genre: lang === 'en' ? ['Relaxing', 'Simulation'] : ['Rahatlatıcı', 'Simülasyon'],
    gamePlatform: 'Web browser',
    playMode: 'https://schema.org/SinglePlayer',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Any',
    browserRequirements: 'JavaScript, WebGL 2',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'TRY' },
  };
  const other = path === 'pomodoro/' ? [] : [
    `<link rel="alternate" hreflang="tr" href="${SITE}">`,
    `<link rel="alternate" hreflang="en" href="${SITE}en/">`,
    `<link rel="alternate" hreflang="x-default" href="${SITE}">`,
  ];
  return [
    `<title>${attr(title)}</title>`,
    `<meta name="description" content="${attr(description)}">`,
    `<link rel="canonical" href="${url}">`,
    ...other,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Korağaç">',
    `<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'tr_TR'}">`,
    `<meta property="og:title" content="${attr(title)}">`,
    `<meta property="og:description" content="${attr(description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${image}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<script type="application/ld+json">${JSON.stringify(game)}</script>`,
  ].join('\n  ');
}

function render(html, path) {
  const { lang, text } = PAGES[path];
  return html
    .replace(/\[\[([^|\]]*)\|([^\]]*)\]\]/g, (_, tr, en) => (lang === 'en' ? en : tr))
    .replace('<!--head-->', () => head(path))
    .replace('<!--text-->', () => readFileSync(`pages/${text}.html`, 'utf8').trim())
    .replaceAll('"./assets/', path ? '"../assets/' : '"./assets/');
}

export const pages = () => ({
  name: 'pages',
  enforce: 'post',
  // Geliştirme sunucusu
  transformIndexHtml(html, { server, originalUrl = '' }) {
    if (!server) return html;
    const path = originalUrl.split('?')[0].slice(1);
    return render(html, path in PAGES ? path : '');
  },
  // Derleme
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const page = bundle['index.html'], template = String(page.source);
      for (const path in PAGES) {
        if (path) this.emitFile({ type: 'asset', fileName: path + 'index.html', source: render(template, path) });
      }
      page.source = render(template, '');
    },
  },
});
