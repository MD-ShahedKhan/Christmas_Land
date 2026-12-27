# Christmas Land

A snowy village where everything makes a sound. Tap the houses, the reindeer or the sky, play a sixteen-sound
soundboard, record a tune, and hang it with a wish for every visitor to hear.

## Run it

You need Node.js 20 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5500. Wishes and play counts are saved in `.data/db.json`. To save them in MongoDB instead,
copy `.env.example` to `.env` and fill in `MONGODB_URI`.

```bash
npm test
```

## What's inside

- **Village:** a snowy evening with a city across the valley. Three children chase each other, throw snowballs and run
  off towards the city. Lights follow the music, a sleigh flies over, and tapping the sky sets off fireworks.
- **Soundboard:** sixteen sounds, played by tapping or with the keys `1234`, `QWER`, `ASDF` and `ZXCV`.
- **Music:** four traditional carols in the public domain, with play, pause, skip and volume.
- **Wishes:** a name, a message and an optional recorded tune, saved by the API. Add email addresses and the wish is
  also sent to someone's inbox with its tune attached as a sound file.

Every sound is made in the browser with the Web Audio API, so there are no audio files and no licences to clear.
Audio starts only after a visitor taps or presses a key.

## How it's organised

| Path | What it does |
| --- | --- |
| `public/` | The website: plain HTML, CSS and JavaScript modules |
| `public/js/audio.js` | The sound engine |
| `public/js/sounds.js` | The sixteen sounds |
| `public/js/music.js` | The carols and the music player |
| `public/js/recording.js` | Turns a tune into a WAV file for emails |
| `public/js/scene.js` | Snow, lights, smoke, fireworks and the sleigh |
| `public/js/children.js` | The children playing in the snow |
| `public/img/` | The village pictures, made by the code in `art/` |
| `art/` | Draws those pictures from scratch. Only needed to change them: run `art/build.sh` on a Mac |
| `api/` | The backend, as Vercel functions |
| `lib/` | Storage, email, checks and rate limits used by the API |
| `server.js` | Runs the site and the API on your computer |

## Turn on email

This is optional. Until it's set up, the email boxes stay hidden and wishes are only hung on the wall.

Emails are sent from a mailbox you own. With Gmail:

1. Turn on 2-Step Verification for the account.
2. Create an app password at https://myaccount.google.com/apppasswords.
3. Copy `.env.example` to `.env` and fill in `MAIL_USER` (the Gmail address) and `MAIL_PASSWORD` (the app password).
4. Restart the site.

Emails arrive from that mailbox under the visitor's name, and replies go to the visitor's own address. Email addresses
are used to send the message and are never saved or shown. The site sends at most 200 emails a day, and refuses to email
wishes that contain links.

## API

| Request | Result |
| --- | --- |
| `GET /api/wishes` | The newest 60 wishes |
| `POST /api/wishes` with `{ name, text, tune? }` | Saves a wish. Five per visitor every ten minutes |
| The same, plus `{ from, to, sound }` | Emails the wish as well. `sound` is a base64 WAV file |
| `GET /api/plays` | How often each sound has been played |
| `POST /api/plays` with `{ counts }` | Adds to those counts |

## Put it on Vercel

1. Push this repository to GitHub and import it in Vercel. No build settings are needed.
2. In the project's **Storage** tab, add a **MongoDB Atlas** database (the free size is enough) and connect it to the
   project. Vercel adds `MONGODB_URI` for you. If you already have an Atlas cluster, add its connection string as
   `MONGODB_URI` under **Environment Variables** instead, and allow access from anywhere (`0.0.0.0/0`) under Atlas's
   **Network Access**, because Vercel's addresses change.
3. For email, add `MAIL_USER` and `MAIL_PASSWORD` in the project's **Environment Variables**.
4. Redeploy.

Without step 2 the site and its sounds still work, but the wishes section says that no database is connected.
Wishes are public and are not moderated, so check them before showing the site to an audience.
