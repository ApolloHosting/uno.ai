# uno.ai — UNO Collector

A mobile-first tracker for UNO collectors. Track all 25 UNO versions you own,
read what makes each one different, ask the rules chatbot (answers come from
that version's rulebook), and scan a card with your camera to identify it.

Live: https://use-unoai.vercel.app

## Features

- **Collection** — checklist of all 25 versions, owned toggle, wishlist flag
  (separate from owned), notes per version, search + filters, progress ring
  and stats. Saved on your device (localStorage).
- **Guide** — what makes each version different, players, age, card count,
  full rulebook summary, edition notes, sources.
- **Rules chat** — pick a version, ask a question, get an answer from that
  version's rulebook only.
- **Camera scan** — point the camera at a UNO card; a vision model identifies
  it and tells you what it does and which versions include it. If the card
  is not clearly visible, it says so instead of guessing.

## Stack

Vanilla HTML/CSS/JS frontend (`public/`), Node + Express server (`api/`,
a Vercel serverless function; `server.js` runs it locally). No build step.
Rulebook data lives in `public/data/versions.json` — one file, 25 versions,
researched against Mattel's official instruction sheets.

## Setup

```bash
npm install
cp .env.example .env   # then fill in your key — .env is gitignored, never commit it
npm run dev            # http://localhost:3000
```

## Environment variables (server only)

| Variable | What it is |
| --- | --- |
| `OPENROUTER_API_KEY` | OpenRouter key. Lives in Vercel's project settings, never in the repo or the browser. |
| `NEMOTRON_MODEL` | Chat model (default: `nvidia/nemotron-3-ultra-550b-a55b:free`). |
| `UNO_VISION_MODEL` | Scan vision model (default: `nvidia/nemotron-3.5-super-vl:free`). |

The browser never sees the key: the server proxies every AI call.

## Deploy

The Vercel project (`uno.ai`) is not Git-linked. Deploy from the Vercel
dashboard/connector with the files in this repo; `vercel.json` rewrites
`/api/*` to the serverless function. The domain is `use-unoai.vercel.app`.
