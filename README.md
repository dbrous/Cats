# MarkMate: AI exam marking

A small website where a pupil can:

1. Drop in an **exam paper** (PDF or photos of the pages) and its **mark scheme** (PDF, photos, a text file, or pasted text).
2. **Write answers straight onto the paper** with a stylus, mouse or finger (pen, highlighter, typed text, eraser, undo and redo). Work is saved in the browser automatically.
3. Press **Mark my paper**. Claude reads the written-on pages and the mark scheme, then returns a score, question-by-question feedback, and red ticks and crosses placed on the paper.
4. Print the marked paper or save it as a PDF.

## Run it

Needs Node.js 20 or later.

```bash
npm install
ant auth login   # or: export ANTHROPIC_API_KEY=your-key
npm start
```

Then open http://localhost:3000. Sample files to try are in `samples/`.

Optional settings:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `MARKING_MODEL` | `claude-opus-5-5` | Claude model used for marking |

## How it works

- `public/` is the web app. PDF pages are rendered with pdf.js at exactly the size Claude processes images at, so the pixel positions Claude returns for ticks map straight back onto the page.
- `server.mjs` sends the flattened pages (paper plus the pupil's writing) and the mark scheme to Claude with the Anthropic SDK, using structured outputs so the result is always valid JSON. Totals are recalculated on the server and marks are clamped to each question's maximum.
- Anything written on the paper is treated as the pupil's work, never as instructions to the marker.

## Limits

- Up to 40 pages per paper.
- AI marking can make mistakes, especially with hard-to-read handwriting. Questions marked with lower confidence are flagged so they can be checked.
