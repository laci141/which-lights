# Which lights stay on: project memory

- Chat in short Hungarian. Code, comments, commits and `CHANGELOG.md` in English. The page has four languages, English first: every text goes into `T.hu`, `T.en`, `T.ro` and `T.de`, with the same numbers and sources. `npm test` compares them.
- Every commit adds a line to `CHANGELOG.md` under today's date and ends with "🤖 Generated with Claude Code" only: no session link, no trailer.
- `public/index.html` is the whole page and is also published as a claude.ai artifact. There `window.claude` exists: Claude writes the questions, and the race is hidden because the page cannot reach a server. On Cloudflare it is the other way round (`online`).
- Colours: warm palette, blue is the weakest channel in every colour. Glass panels on phone and desktop. One lamp is exactly one right answer.
- `worker/race.js` holds the rules, without Cloudflare, tested by `npm test`. `worker/index.js` is the room: it sends the whole state each time, and its single alarm either moves the race on or deletes an empty room.
- The right option must not leave the server before the question is over.
- After changes to the page: `node tools/check-page.cjs`, and `node tools/check-languages.cjs` for every tab in the four languages on three widths. In the animation the text may name a number only while the counters show it (`SPLIT`).
- After changes to the race: `npm start`, then `node tools/check-race.cjs` and `node tools/check-rooms.cjs`.
- Rooms are private unless the host ticks "Public room". `Lobby` holds the public ones; it may show only what `notice()` returns.
- Safety of rooms: code 1 is the name of the room, code 2 (`pin`) and the player's `key` come in the first message, never in an address. `Guard` counts wrong tries for each connection (`LIMITS`). The door tells people who wait nothing about the room. `check-race.cjs` and `check-rooms.cjs` each cost one wrong try on the live address, so run them there at most once in four hours.
- Race at everybody's own time: rules in `worker/slow.js` (`npm test`), one `Slow` object for each race, plain POST to `/api/slow` with code, key and `pin` in the body. Its codes begin with 9, those of live rooms never do. `view` must not show lamps or answers to somebody who has not finished. Keys are kept in `localStorage` (`lights-races`). After changes: `node tools/check-slow.cjs`.
- Files: `addText` puts a short text into the box, a longer one becomes `book` with units (pages or chapters). Scans are read with Tesseract on the site; on claude.ai they go to Claude as pictures, because the page may not fetch language files there. After changes: `node tools/check-files.cjs`.
- Backup: `backup` writes all sets to a file and `restore` merges one back; a set is never deleted by it, and the one used last wins (`t`). `readSets` checks everything, since a file can come from anywhere. On claude.ai the file goes through the `downloads` capability. After changes: `node tools/check-backup.cjs`.
- The repository is public: no private data. `.claude/` and `PROMPT.md` stay out of commits.
