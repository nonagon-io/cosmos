# Contributing

Thanks for helping. The most useful things are fixes and additions to the data: a number that's wrong, a missing star cluster or galaxy, an event worth a place on the timeline, a better translation. Bug reports are welcome too.

Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md). Report anything that breaks it to conduct@nonagon.info.

For a change to the code, open an issue first and say what you have in mind. The rendering is tuned by hand for both looks and frame rate, so a change that looks small can slow the Galaxy views down. It's easier to agree on the approach before you put work in.

## Setting up

```
npm install
npm run dev     # http://localhost:5173
npm run check   # types, lint and the data check, the same as CI
```

## Adding or fixing data

Everything is in `data/` as YAML, checked against `src/data/schema.ts`. The README's "Editing the data" section says what each file holds. Copy an entry like yours and change it.

- Every fact needs a source. Put it in `sources` (a paper, a NASA or ESA page, a catalogue) so a reviewer can check it. Wikipedia is fine for finding the source but not as the source.
- Add `wikidata` with the item's Q-id when it has one.
- Ids are URLs: each object has a page at `/<id>/` and `/en/<id>/`. Don't rename an existing id. If one really is wrong, say so in an issue and we'll add a redirect.
- Text: the site is Thai first, so `title` and `desc` in the main files are Thai, and English goes in `data/i18n/en/`. If you don't write Thai, put your English in both places and say so in the pull request; we'll translate it.
- Photos must be openly licensed (public domain, CC0, CC BY or CC BY-SA) with the credit the licence asks for, and cut down to 640 px. ESA/Hubble, ESA/Webb, ESO, NOIRLab and NASA all have pictures that qualify. Say where each one is from.
- A new moon, comet, asteroid or spacecraft also needs a step in `scripts/fetch-data.ts` to download its orbit. Ask in the issue if you're unsure how.
- Leave the link previews in `public/og/` alone. We take them after merging.

## Pull requests

- Keep each one to one thing: one object, one fix.
- Run `npm run check` before pushing. CI runs the same on every pull request.
- Add a screenshot when the change shows up in the app.
- Commit messages are short and plain, like "add the Tarantula Nebula" or "fix Io's radius".
- Code follows Biome (`npm run format`), described under "Code style" in the README.

## License

What you contribute is under the same terms as the rest: code under MIT (see `LICENSE`), and data and pictures under the licence of their source. Only send what you have the right to share.
