/**
 * i18n: the site's two languages.
 *
 * English lives at "/…", Chinese (Simplified) at "/zh/…". Every component
 * works out its language from the URL with getLang(Astro.url), so nothing
 * has to be passed down. UI text comes from the dictionary in ./ui.ts;
 * posts and projects come from ./content.ts (machine-translated by
 * scripts/translate.mjs, see README-i18n in that file).
 *
 * To add a language later: add its code to LANGS, a dictionary in ui.ts,
 * a folder in src/pages/<code>/ (copy src/pages/zh), and its DeepL code in
 * scripts/translate.mjs.
 */
import { ui, type UIKey } from "./ui";

export const LANGS = ["en", "zh"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "en";

/** BCP-47 tag for <html lang> and Intl. */
export const LOCALE: Record<Lang, string> = { en: "en-US", zh: "zh-CN" };
/** Name of each language, written in that language (for the switch). */
export const LANG_NAME: Record<Lang, string> = { en: "English", zh: "中文" };
export const LANG_SHORT: Record<Lang, string> = { en: "EN", zh: "中文" };

const PREFIX = /^\/(zh)(?=\/|$)/;

export function getLang(url: URL): Lang {
  const m = url.pathname.match(PREFIX);
  return (m?.[1] as Lang) ?? DEFAULT_LANG;
}

/** The path without its language prefix: "/zh/projects" → "/projects". */
export function stripLang(path: string): string {
  return path.replace(PREFIX, "") || "/";
}

/**
 * An internal link in the given language. External links, mail links,
 * anchors and files (/resume.pdf) are returned as they are.
 */
export function lp(path: string, lang: Lang): string {
  if (!path.startsWith("/") || path.startsWith("//") || /\.[a-z0-9]+$/i.test(path.split(/[?#]/)[0])) return path;
  const bare = stripLang(path);
  if (lang === DEFAULT_LANG) return bare;
  return bare === "/" ? `/${lang}/` : `/${lang}${bare}`;
}

/** The same page in another language. */
export function switchPath(url: URL, to: Lang): string {
  return lp(stripLang(url.pathname), to) + url.search + url.hash;
}

/** A translate function for one language; falls back to English. */
export function useT(lang: Lang) {
  return (key: UIKey, vars?: Record<string, string | number>): string => {
    let s: string = (ui[lang] as Record<string, string>)[key] ?? ui.en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

export function fmtDate(
  d: Date | string,
  lang: Lang,
  opts: Intl.DateTimeFormatOptions = { year: "numeric", month: "long", day: "numeric" },
): string {
  return new Date(d).toLocaleDateString(LOCALE[lang], opts);
}
