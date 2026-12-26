<p align="center">
  <img src="docs/banner.svg" alt="Word Rise: live polls for training and teaching" width="100%">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#run-a-session">Run a session</a> ·
  <a href="#reuse-and-customize">Reuse and customize</a> ·
  <a href="#development">Development</a>
</p>

Word Rise is a ready-made voting app for trainers and teachers. Put a question on the projector, let the room answer by scanning a QR code, and watch the results move as votes arrive.

## Why I made this

Asking the room a question is one of the simplest ways to keep a training session or a lecture interactive. Building a voting app for it is not something a trainer or teacher should have to do.

So this one is already built. You host it yourself, write your own questions, and choose how each result looks. When the next class comes, you use the same board again.

## What you get

- **Easy to join.** Participants scan a QR code and answer in the browser, with no app or account.
- **Four question types.** Open text, single choice, multiple choice and true/false, with up to four questions on a board.
- **Live results.** The projected screen updates as people answer.
- **Five visual effects.** Any effect works with any question type, and each question has its own.
- **Your data.** Answers are anonymous, stored in a SQLite file on your server, and can be exported as CSV.

| Effect | What the room sees |
|---|---|
| 3D perspective field | The top six answers as tilted 3D blocks, with the leader highlighted |
| Ranked bars | A bar per answer with counts and shares, re-ranked live |
| Bubble pool | Bubbles that swell and jostle as votes come in |
| Constellation | Answers as linked stars, with the most voted in the centre |
| Letterpress | Ink impressions that deepen with repeat votes, with the lead in gold |

## Quick start

You need Docker with the Compose plugin.

1. Copy the example settings:

   ```sh
   git clone https://github.com/musclebigger/survey-word-cloud.git
   cd survey-word-cloud
   cp .github/deploy/.env.example .github/deploy/.env
   ```

2. Edit `.github/deploy/.env`. To try it on your own computer, replace the `SURVEY_DOMAIN` line and set a password of at least 12 characters:

   ```sh
   SURVEY_HOST_PASSWORD=<your password>
   SURVEY_DOMAIN=:80
   SURVEY_PUBLIC_URL=http://localhost
   ```

3. Build and start it:

   ```sh
   docker compose -f .github/deploy/compose.yaml --env-file .github/deploy/.env up -d --build
   ```

4. Open <http://localhost/admin> and log in.

The QR code has to lead to an address that participants' phones can reach, so `localhost` is only good for a trial on one machine. For a real session, run Word Rise on a server. With a domain name, HTTPS is set up automatically. See the [deployment guide](.github/deploy/README.md) (in Chinese).

## Run a session

1. **Create an event** for your course or workshop, then add a **board** to it.
2. **Write the questions** and pick an effect for each one. The preview uses your own question and options.
3. **Open the screen** on the projector, using the browser you logged in with.
4. **Start collecting** and share the board's QR code or link.
5. **Stop collecting** when you are done, and export the results as CSV if you want to keep them.

## Reuse and customize

**Use a board again.** A board keeps its questions, effects and QR code. For the next class, export the results, clear the answers and start collecting again.

**Change it as you go.** Edit the questions or effects and publish them as a new version. The link stays the same, the new version starts from zero, and earlier versions and their answers stay in the database.

**Mix and match.** Effects are reusable templates for showing results. They are not tied to a question type, so you can switch the look without rewriting the question.

**Add your own effect.** An effect is one self-contained folder in `frontend/src/effects/`. Create it, add it to `registry.ts`, and it appears in the effect picker. The backend does not change. The [frontend README](frontend/README.md) describes the interface.

## Development

You need stable Rust and Node 20.19 or newer.

Start the backend, which listens on `127.0.0.1:8080`:

```sh
cd backend
SURVEY_HOST_PASSWORD='<at least 12 characters>' cargo run --locked
```

In PowerShell, set the password first with `$env:SURVEY_HOST_PASSWORD = '<at least 12 characters>'`.

Then start the frontend in a second terminal and open <http://127.0.0.1:5173>:

```sh
cd frontend
npm install
npm run dev
```

| Folder | Contents | Built with |
|---|---|---|
| [`backend/`](backend/README.md) | API, live updates and storage | Rust, axum, SQLite |
| [`frontend/`](frontend/README.md) | Admin, participant and screen pages, plus the effects | React, TypeScript, Vite |
| [`.github/deploy/`](.github/deploy/README.md) | Docker images, Compose file and server setup | Docker, Caddy |

The backend and deployment docs are in Chinese. The frontend README is in English and [Chinese](frontend/README.zh-CN.md).
