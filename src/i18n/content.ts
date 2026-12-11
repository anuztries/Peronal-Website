/**
 * Posts and projects in the reader's language.
 *
 * Each entry is written in one language (frontmatter `lang`, default en).
 * For any other language the translated copy in src/content/i18n is used,
 * if there is one; otherwise the original is shown, so a brand-new post is
 * never missing, just untranslated until the next build.
 */
import { getCollection, type CollectionEntry } from "astro:content";
import type { Lang } from "./index";

type Kind = "blog" | "projects";

export type Localized<K extends Kind> = CollectionEntry<K> & {
  /** what to pass to render(): the translation, or the original */
  body$: CollectionEntry<K> | CollectionEntry<"translations">;
  /** the language this copy is written in */
  shownLang: Lang;
  /** the language it was written in, when this copy is a translation */
  translatedFrom?: Lang;
  translator?: string;
};

let cache: Map<string, CollectionEntry<"translations">> | null = null;
async function translations() {
  if (!cache) {
    cache = new Map();
    for (const t of await getCollection("translations")) cache.set(t.id, t);
  }
  return cache;
}

export async function localize<K extends Kind>(kind: K, entry: CollectionEntry<K>, lang: Lang): Promise<Localized<K>> {
  const src = (entry.data as { lang?: Lang }).lang ?? "en";
  if (src === lang) return { ...entry, body$: entry, shownLang: src };
  const tr = (await translations()).get(`${lang}/${kind}/${entry.id}`);
  if (!tr) return { ...entry, body$: entry, shownLang: src };
  return {
    ...entry,
    data: { ...entry.data, title: tr.data.title, description: tr.data.description },
    body$: tr,
    shownLang: lang,
    translatedFrom: src,
    translator: tr.data.translator,
  };
}

export async function localizeAll<K extends Kind>(kind: K, entries: CollectionEntry<K>[], lang: Lang) {
  return Promise.all(entries.map((e) => localize(kind, e, lang)));
}

/** Shared getStaticPaths for /projects/[slug] and /zh/projects/[slug] (and blog). */
export async function entryPaths<K extends Kind>(kind: K) {
  const all = (await getCollection(kind)) as CollectionEntry<K>[];
  return all
    .filter((e) => !(e.data as { draft?: boolean }).draft)
    .map((e) => ({
      params: { slug: e.id.replace(/\.md$/, "").replace(/\s+/g, "-").toLowerCase() },
      props: { entry: e },
    }));
}
