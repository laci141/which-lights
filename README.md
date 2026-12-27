# Which lights stay on

A study page: it quizzes you from your own material, brings every question back on a later day, and lets two to eight people race each other. Hungarian, English, Romanian and German. One HTML file without a build step, and a small Cloudflare Worker for the rooms.

## Parts

| Tab | What happens |
| --- | --- |
| Quiz me | Questions from pasted lines, Word, text, PDF or EPUB files and photos; they return after 1, 3, 7, 14 and 30 days |
| Race | Two to eight players answer the same questions; every right answer lights a lamp in their tower. Everybody plays at their own time while the host keeps the race open, and the ranking grows as they finish |
| Animation | One minute about two students and what they still know a week later |
| Try the methods, What is true | Small experiments, and study methods sorted by how well they are supported, with sources |

## Questions

One line for each question: `question = answer`. For a race, wrong answers may follow: `question = answer | wrong | wrong | wrong`. Without them the page uses answers to the other questions, or nearby numbers.

The site runs no AI and needs no key. For ordinary text it offers two ways: a finished request to copy into ChatGPT, Gemini, Claude or any other AI chat, whose reply starts the quiz when you paste it back (with "No upload, just the prompt" the document is attached there and never comes to this page), or simple fill-in questions made on the page.

The questions are kept in the browser. "Save to a file" puts all sets with their progress into one `.json` file, and "Load a file" brings them back, also on another device. The page reminds you when the last file is ten days old and something has changed since.

## What can be uploaded

Works: Word `.docx`, PDF, scanned PDF, EPUB, `.txt`, `.md`, `.csv`, and photos of printed pages (`.jpg`, `.png`, `.webp`). Does not work: old `.doc`, Kindle books, books with copy protection, PDFs with a password, handwriting, PowerPoint, Excel, HEIC, sound and video.

One quiz uses up to 60,000 characters. From a longer file you choose pages or chapters, and the page offers the next part afterwards. Pictures of text are read in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js) in English, Hungarian, Romanian or German; the file is not uploaded. Inside Claude, Claude looks at the pages itself.

Files to try are in [`public/examples`](public/examples). The text, Word and PDF files were made for this project. `human-skeleton.jpg` is a copy of [Human skeleton front en.svg](https://commons.wikimedia.org/wiki/File:Human_skeleton_front_en.svg) by LadyofHats (Mariana Ruiz Villarreal), public domain.

## Race

The room asks the questions, keeps the time (20 seconds each) and counts. The right option leaves the server only when the question is over. Most lamps win; with equal lamps the shorter answering time. A player who loses the connection comes back to the same place. Names and questions are deleted about ten minutes after everybody has left.

A room has two codes of 32 random digits. The first is also in the invitation link, the second is not and should be sent somewhere else. Whoever has both comes to a waiting room, and the host lets them in or not; the host can also remove a player, which changes the second code. After three wrong codes an internet connection has to wait four hours. Codes that are too short or mixed up are noticed in the browser and cost no try.

Rooms are private. Their host can tick "Public room"; then the Race tab lists it with the host's name, the name of the questions, the number of players and whether it is racing. Anybody may then ask to join without the codes.

## Run

```bash
npm install
npm start
```

opens the page and its rooms on http://localhost:8787.

## Test

```bash
npm test
node tools/check-page.cjs
node tools/check-race.cjs
node tools/check-rooms.cjs
node tools/check-files.cjs
```

The first tests the rules, the second the page, the third plays a race with eight browsers the fourth looks at the list of public rooms and the fifth adds long and scanned files, these three against `npm start`. The last four need Playwright.

## Deploy

On Cloudflare, connect this repository under Workers & Pages. No build command; the deploy command is `npx wrangler deploy`. From then on every push to `main` goes live. The rooms need no database set-up.

## License

MIT, see [LICENSE](LICENSE). Use it, change it, share it.
