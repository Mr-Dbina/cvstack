# CV Stack

Build a CV that applicant tracking systems can read, then download it as a PDF. CV Stack also writes cover letters and tracks job applications.

## Features

- **CV editor:** three templates, a live preview, style controls, A4 and Letter paper, and a PDF with real text.
- **AI interview:** answer questions and the AI sorts the answers into a CV. The form works without AI.
- **Cover letters:** the AI writes a letter from the facts in a CV, or you start from an outline.
- **Application board:** six stages from Favourites to Hired, with drag and drop or a menu.
- **Works without an account:** everything is saved in the browser. Sign in with Google to sync between devices.
- **Installable and offline:** editing works offline after the first visit. PDF export works offline after a CV has been opened once online. AI and sync need a connection.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, `@react-pdf/renderer`, IndexedDB |
| API | Hono on Cloudflare Workers |
| Storage | Cloudflare D1 (data) and R2 (photos) |
| AI | Groq, `openai/gpt-oss-20b` |
| Hosting | Vercel serves the site and proxies `/api` to the Worker |

## Local setup

You need Node.js 24.15 or newer, a Google OAuth client and a Groq API key. Without the keys, only sign-in and AI do not work.

1. Install the packages:
   ```sh
   npm install
   ```
2. Copy `api/.dev.vars.example` to `api/.dev.vars` and fill in the values. `IP_HASH_SECRET` can be any long random text.
3. Add `http://localhost:5173/api/auth/google/callback` as a redirect URI of the Google OAuth client.
4. Start the API. This also applies the migrations to the local database:
   ```sh
   npm run dev:api
   ```
5. Start the site in a second terminal, then open http://localhost:5173:
   ```sh
   npm run dev
   ```

The service worker only runs in a production build.

| Command | What it does |
|---|---|
| `npm test` | Runs all tests |
| `npx tsc --noEmit` | Checks the types |
| `npm run build` | Checks the types and builds the site into `dist` |

## Deployment

### First time

1. Create the D1 database and the R2 bucket, then put the database ID in `wrangler.jsonc`:
   ```sh
   npx wrangler d1 create cvstack
   npx wrangler r2 bucket create cvstack-photos
   ```
2. Set the Worker secrets. Run this once for each of `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GROQ_API_KEY`, `IP_HASH_SECRET` and `ORIGIN_SECRET`:
   ```sh
   npx wrangler secret put GOOGLE_CLIENT_ID
   ```
3. Import the repository in Vercel. Set the environment variable `ORIGIN_SECRET` to the same value as in the Worker.
4. Check that the address in `vercel.json` is the address of your Worker.
5. Add `https://<your-site>/api/auth/google/callback` as a redirect URI of the Google OAuth client.

### Every release

Keep this order, because the new code needs the new tables:

```sh
npm test
npm run build
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
git push origin main
```

Vercel deploys the site after the push when the repository is connected to it.

## Metrics

The `events` table counts started CVs, interviews, exports and ratings. An event holds no CV text. It has the user ID when the visitor is signed in, and it is deleted with the account.

```sh
npx wrangler d1 execute DB --remote --command "SELECT name, COUNT(*) AS events, AVG(rating) AS rating FROM events GROUP BY name"
```
