/** Sayfanın dili <html lang> ile gelir. */
const english = typeof document !== 'undefined' && document.documentElement.lang === 'en';

export const lang = (tr: string, en: string) => (english ? en : tr);
