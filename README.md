<<<<<<< HEAD
# Christmas Land

A snowy village where everything makes a sound. Tap the houses, the reindeer or the sky, play a sixteen-sound
soundboard, record a tune, and hang it with a wish for every visitor to hear.

## Run it

You need Node.js 20 or newer. There is nothing to install.

```bash
npm run dev
```

Open http://localhost:5500. Wishes and play counts are saved in `.data/db.json`.

```bash
npm test
```

## What's inside

- **Village:** snow, garland lights that follow the music, a flying sleigh, and fireworks wherever you tap the sky.
- **Soundboard:** sixteen sounds, played by tapping or with the keys `1234`, `QWER`, `ASDF` and `ZXCV`.
- **Music:** four traditional carols in the public domain, with play, pause, skip and volume.
- **Wishes:** a name, a message and an optional recorded tune, saved by the API.

Every sound is made in the browser with the Web Audio API, so there are no audio files and no licences to clear.
Audio starts only after a visitor taps or presses a key.

## How it's organised

| Path | What it does |
| --- | --- |
| `public/` | The website: plain HTML, CSS and JavaScript modules |
| `public/js/audio.js` | The sound engine |
| `public/js/sounds.js` | The sixteen sounds |
| `public/js/music.js` | The carols and the music player |
| `public/js/scene.js` | Snow, lights, fireworks and the sleigh |
| `api/` | The backend, as Vercel functions |
| `lib/` | Storage, checks and rate limits used by the API |
| `server.js` | Runs the site and the API on your computer |

## API

| Request | Result |
| --- | --- |
| `GET /api/wishes` | The newest 60 wishes |
| `POST /api/wishes` with `{ name, text, tune? }` | Saves a wish. Five per visitor every ten minutes |
| `GET /api/plays` | How often each sound has been played |
| `POST /api/plays` with `{ counts }` | Adds to those counts |

## Put it on Vercel

1. Push this repository to GitHub and import it in Vercel. No build settings are needed.
2. In the project's **Storage** tab, connect an **Upstash Redis** database. Vercel adds `KV_REST_API_URL` and
   `KV_REST_API_TOKEN` for you.
3. Redeploy.

Without step 2 the site and its sounds still work, but the wishes section says that no database is connected.
Wishes are public and are not moderated, so check them before showing the site to an audience.
=======
# Christmas_Land
Website for Hackathon Project
>>>>>>> 6fc14c2f982b6b5cd2c8dacb0cbac4e1c37399de
