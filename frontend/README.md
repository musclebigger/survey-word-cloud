# Word Rise frontend

English | [简体中文](README.zh-CN.md)

A multi-page app built with Vite, React and TypeScript. Questions and results all come from the backend (see the API reference in [backend/README.md](../backend/README.md), in Chinese), and the frontend ships with no preset questions. Effects belong to the presentation layer, so the frontend provides them.

| Page | Entry | URL |
|---|---|---|
| Admin | `admin.html` → `src/pages/admin` | `/admin` event list, `/admin/events/:id` boards in an event, `/admin/events/:id/boards/new` new board, `/admin/boards/:id` board details |
| Participant | `guest.html` → `src/pages/guest` | `/join/:board`, the address in the QR code |
| Screen | `screen.html` → `src/pages/screen` | `/screen/:board`, which needs an admin login in the same browser |

`/` redirects to `/admin`. All page URLs are generated in `src/lib/urls.ts`. The server-side routing rules live in `vite.config.ts` (development) and `.github/deploy/Caddyfile` (production). Keep the two in sync.

## Development

You need Node 20.19 or newer. Node 22 is recommended.

```sh
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173, with /api proxied to SURVEY_BACKEND (default http://127.0.0.1:8080)
npm run build      # type-checks, then builds to dist/
npm run preview    # previews the build on port 4173
```

## Structure

```
src/
├── lib/              API types and client, urls, useLive (SSE updates with coalesced refreshes)
├── components/       Stage (screen frame), Field (effect host), Brand
├── effects/          Screen effect renderers, one folder per effect
│   ├── types.ts      EffectDefinition / FieldEffect / EffectSnapshot interfaces
│   ├── registry.ts   All available effects
│   ├── blocks/       3D perspective blocks
│   ├── bars/         Ranked bars
│   ├── bubbles/      Bubble pool (Canvas, with its own simple physics)
│   ├── constellation/ Constellation (Canvas, linked by a minimum spanning tree)
│   └── letterpress/  Letterpress (repeat votes deepen the ink)
├── pages/
│   ├── admin/        Routing, session (login), pages, components/
│   ├── guest/        Participant page, with inputs for each question type
│   └── screen/       Projected screen
└── styles/
```

## Effects

An effect decides how a question is shown on the screen. The admin picks one for each question, and **effects are not tied to question types**. Results for every type have the same shape, `{submission_count, items:[{key, label, count, share}]}`, so any effect can display them.

An effect is a self-contained presentation plugin: its name, description and renderer all live in `src/effects/<id>/`. The backend stores only each question's `effect_id` and knows nothing about how the effect looks. The effect cards in the admin run the real renderer as a live preview, using the current question's type and options.

An effect must cope with any data. There may be only 2 items (true/false) or dozens (open text), and choice questions also include options with 0 votes.

### Add an effect

1. Create `src/effects/<id>/index.ts`:

   ```ts
   export const myEffect: EffectDefinition = {
     id: 'my-effect',            // stored on the question; lowercase letters, digits, - and _ only
     name: 'My effect',
     description: 'One sentence about the effect',
     mount(container, { still }) { // use DOM, Canvas or WebGL inside the container; when still is true, skip idle animation (thumbnails)
       return {
         render(snapshot) { /* snapshot.items is sorted by votes, highest first */ },
         destroy() { /* stop animations and release resources */ },
       };
     },
   };
   ```
2. Register it in `src/effects/registry.ts`. The backend needs no changes.

Edits to questions and effects in the admin stay in a draft until you click Publish, which releases them as a new version. Until then, participants and the screen keep seeing the old version.

If a question's stored effect id no longer exists in the current frontend, the screen says the effect is unavailable, and the admin can choose another one for that question.

An effect renders only the area inside the stage. `Stage` draws the question, response count, answer list and status bar. Keep an effect's styles in its own folder and scope them with the effect's root class name.
