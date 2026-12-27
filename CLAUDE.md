# Which lights stay on: project memory

## Rules
- Chat in short Hungarian. Code, comments, commits and `CHANGELOG.md` in English. The page has four languages, English first: every text goes into `T.hu`, `T.en`, `T.ro` and `T.de`, with the same numbers and sources. `npm test` compares them.
- Every commit adds a line to `CHANGELOG.md` under today's date and ends with "🤖 Generated with Claude Code" only: no session link, no trailer.
- The repository is public: no private data. `.claude/` and `PROMPT.md` stay out of commits.
- A push to `main` goes live by itself. Work on a branch, show pictures, and merge after the owner's OK. The claude.ai artifact is published separately.
- The quiz comes first on the page, on purpose. Nothing starts by itself, only after a click. No clock in the race: it stresses people and hardly stops anybody from looking things up.
- Colours: warm palette, blue is the weakest channel in every colour. Glass panels on phone and desktop. One lamp is exactly one right answer.

## Page (`public/index.html`, the whole page)
- It is also published as a claude.ai artifact. There `window.claude` exists: Claude writes the questions, and the race is hidden because the page cannot reach a server. On Cloudflare it is the other way round (`online`).
- `render` draws the panel again with `innerHTML`. News from the server goes through `gently`, so that a button held down does not lose its click; a file input also listens after it was replaced.
- Two ways to questions: A, upload here (`make`, `howBox`); B, a window with four animated steps (`#pop`, `openAway`, `awayRequest`) for an AI that gets the document itself. `lines` reads the replies, `heading` the line "title: … | pages".
- Files: `addText` puts a short text into the box, a longer one becomes `book` with units (pages or chapters). Scans are read with Tesseract on the site; on claude.ai they go to Claude as pictures, because the page may not fetch language files there.
- Backup: `backup` writes all sets to a file and `restore` merges one back; a set is never deleted by it, and the one used last wins (`t`). `readSets` checks everything, since a file can come from anywhere. On claude.ai the file goes through the `downloads` capability.
- Animation: the text may name a number only while the counters show it (`SPLIT`). The name of the picture (`#stageText`) says what can be seen.

## Race
- The race on the page: everybody plays at their own time. Rules in `worker/slow.js`, one `Slow` object for each race, plain POST to `/api/slow` with code, key and `pin` in the body, never in an address. The host opens and closes it (`open`, green ON and red OFF); nobody opening it for 60 days deletes it. `view` must not show lamps or answers to somebody who has not finished. Keys are kept in `localStorage` (`lights-races`). The bar of the host (`#knock`) lies at the top of every tab.
- The older race, all at the same time with 20 seconds for each question, and the public rooms are shown only at `/?live`: rules in `worker/race.js`, room in `worker/index.js`. The right option must not leave the server before the question is over; `Lobby` may show only what `notice()` returns.
- Codes have 32 digits. Those of `Slow` begin with 9, those of live rooms never do. `Guard` counts wrong tries for each connection (`LIMITS`). The door tells people who wait nothing about the race.

## Checks
- `npm test` for the rules and the languages. In a browser: `check-page` (animation, experiments), `check-languages` (every view, four languages, three widths) and `check-backup` need no server; `check-files`, `check-slow`, `check-race` and `check-rooms` need `npm start` or an address.
- `check-race` and `check-rooms` each cost one wrong try on the live address, so run them there at most once in four hours. On this computer run them one after the other with an empty `.wrangler/state`.
- `check-page` measures the speed of the animation and fails on a busy computer: run it alone.
- Put a mistake in on purpose and see that the check catches it.
