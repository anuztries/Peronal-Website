# English / 中文

The site is served in English at `/…` and Chinese (Simplified) at `/zh/…`.
The language switch is in the phone Settings popover, and at the top right
on desktop.

## Writing a post or project

Write it as usual in `src/content/blog` or `src/content/projects`. That's it.
On the next build, `scripts/translate.mjs` sends it to DeepL and saves the
Chinese copy in `src/content/i18n/zh/…`. Posts written in Chinese work too:
add `lang: zh` to the frontmatter and an English copy is made instead.

Only new or edited files are translated; unchanged ones are skipped.

## One-time setup: the DeepL key

1. Create a free account at https://www.deepl.com/pro-api and copy the
   API key (free keys end in `:fx`).
2. Netlify → your site → Site configuration → Environment variables →
   add `DEEPL_API_KEY` with that key. Do it for each Netlify site you deploy.
3. Redeploy. The build log shows `[translate] ✓ …` lines.

Without a key the build still works; untranslated pages just show the
original text.

## Useful commands

- `npm run translate:check` lists what would be translated (sends nothing).
- `DEEPL_API_KEY=… npm run translate` translates locally. Commit
  `src/content/i18n` afterwards to keep those copies for good.

## Fixing a translation by hand

Edit the file in `src/content/i18n/…` and set `locked: true` in its
frontmatter. The translator will never overwrite it.

## Buttons, menus and other UI text

These are in `src/i18n/ui.ts` (English first, then Chinese). Components
read them with `useT(getLang(Astro.url))`. A key with no Chinese yet falls
back to English.

## New pages

Add the page under `src/pages/` as usual, then a two-line copy under
`src/pages/zh/` that imports it (see the existing ones). Write internal
links as English paths and wrap them in `lp(path, lang)`.
