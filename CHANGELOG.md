# Changelog

## 2026-12-27

### Added
- Questions from any AI chat: buttons for ChatGPT, Gemini and Claude copy the finished request and open the chat, a fourth one only copies it. The reply, pasted back, starts the quiz.
- Sets of 35, 50, 75 and 100 questions. A chat may send them in several answers, and Claude writes them in portions. The chosen number is remembered.
- Two ways to new questions, A and B, as two cards with pictures. A: upload here. B: a window with four animated steps and a finished request for an AI that already has the document. The questions come back with its title and number of pages, and a part of the document can be named.
- Save all sets with their progress to a file and load it again, here or on another device, with a reminder when the last file is ten days old. `tools/check-backup.cjs` checks it.
- A warning when the browser has no room left or does not allow saving, and a request to the browser to keep the data.
- A race that everybody plays at their own time. The host opens and closes it with a switch (green ON, red OFF); there is no deadline. Requests to join wait for the host, players can stop between questions, and whoever has finished sees the order of all who have finished so far. `tools/check-slow.cjs` checks it.

### Changed
- The Race tab offers only this kind of race. The older one, all at the same time, and the list of public rooms are at `/?live`.
- `CLAUDE.md` is sorted by topic and up to date.
- The request asks for one code block in plain text, and the page also reads replies with escaped signs or an equals sign inside an answer.
- The host has one bar at the top of the screen, on every tab and in full screen: the switch of the race, and below it who is at the door.
- A race has no clock any more: a question waits for its answer, only the lamps count, and equal lamps share a place. Before the start the page asks players to answer from memory.

### Fixed
- Animation: dragging over the picture winds the film instead of starting it, scenes without a number show a small name plate instead of an empty box, and the whole text can be opened.
- The name of the picture for screen readers matches the numbers on the screen, and hidden numbers of other scenes are gone.
- The word pairs keep their place when somebody leaves them in the middle.
- A click is no longer lost when news from the server arrives while the button is held down.
- A chosen file is no longer lost when the page is drawn again while the file dialog is open.

## 2026-12-26

### Added
- The study page: quiz from your own material, one minute animation, experiments, and a sourced list of study methods.
- Race for two to eight players in a room with a code: same questions, 20 seconds each, one lamp for each right answer, then a ranking and the questions worth another look.
- A street of two to eight towers with eight different students who think, are ready, cheer or are disappointed; crown, confetti and fireworks for the winner.
- Question lines with wrong answers, `question = answer | wrong | wrong | wrong`, a button that copies them, and one that copies a request for Claude to write them.
- MIT license.
- Animation: time shown, seven chapters to jump to, speed, start over, a click on the picture and keys (Space, K, arrows, Home, End, F) to play, pause and jump. The last picture sums up the main numbers.
- `tools/check-page.cjs` checks the page without a server in a real browser.
- "What can I upload?" on the page, with free files to try: text, Word, PDF and a picture.
- Public rooms: the host can tick "Public room", and the Race tab lists these rooms with their number of players. Rooms stay private otherwise. `tools/check-rooms.cjs` checks it.
- Long files: choose pages or chapters of a PDF, Word, EPUB or text file; the next part is offered afterwards.
- EPUB books without copy protection.
- Scanned PDFs and photos of printed pages are read on the reader's own device, in four languages. `tools/check-files.cjs` checks long and scanned files.
- Simple fill-in questions made on the page itself, without Claude. They skip words that the sentence repeats and single digits.
- Waiting room: the host sees who is at the door at the top of the panel, lets them in or not, and can remove players.
- Romanian and German, next to Hungarian and English: all texts, word pairs, the bone quiz and its example file. Four buttons at the top (HU, EN, RO, DE) choose the language, and the browser remembers it.
- `tests/languages.test.mjs` compares the four languages (same texts, numbers and sources, nothing left in English), and `tools/check-languages.cjs` looks at every tab in each of them on three widths.
- Content security policy, and fingerprints (sha384) for the libraries that the page loads.

### Changed
- The tabs have their own row on screens narrower than 1640 pixels, so that none is cut off in any language.
- Simple fill-in questions from German text ask for nouns.
- A room has two codes of 32 random digits instead of one of four letters; the second is not in the link. After three wrong codes an internet connection waits four hours. Codes no longer reach the logs.
- "Make my questions" on the site no longer ends in an error for ordinary text: it offers Claude (copy the request, open Claude, paste the reply, the quiz starts) or simple questions at once.
- Nothing starts by itself any more: the animation waits for a click, and the word pairs can be paused and turned back and forth.

### Fixed
- The line "From your material" under an answer only said "From".
- The names of the page areas for screen readers, the seconds in the ranking and the quotation marks follow the chosen language.
- The last card of an odd list on "What is true" left an empty place beside it.
- The full screen button disappeared where the browser refuses full screen. Now the picture fills the page there, and the button stays and leads back.
- The percentages were missing at the end of the animation, and its text named numbers before the counters showed them.
- Numbers and windows of the experiments change together.
- A fifth click in the spacing experiment removed the whole plan.
- Dragging over the picture selected its text, and labels of hidden scenes were left in the page.
- The position was read out as a long fraction, and the browser tab kept its English title in Hungarian.
- The panel faded in from invisible after every change of section.
