# Animal Picture App

A small TypeScript microservice that fetches random pictures of **cats, dogs and bears**, stores them in an embedded SQLite database, and serves them back over a REST API.

- **Cats:** [cataas.com](https://cataas.com). `placekitten.com` from the brief is offline.
- **Dogs:** [place.dog](https://place.dog)
- **Bears:** [placebear.com](https://placebear.com). The app requests a random size each time because placebear returns the same image for the same size.

Image bytes are stored in the database, not just the URLs, because these URLs return a different picture on every call. See [docs/PRD.md](docs/PRD.md) for the full requirements and design decisions.

## Run with Docker (recommended)

Requirements: Docker with Compose v2. Nothing else: the database is embedded and ships with the app.

```bash
docker compose up --build -d
curl http://localhost:3000/health        # {"status":"ok"}
```

Then open:

- **UI:** http://localhost:3000/. Pick an animal and a count, fetch pictures, and show the latest one.
- **API docs (Swagger UI):** http://localhost:3000/api/docs. The raw OpenAPI spec is at `/api/openapi.json`.

Pictures are stored in the `pictures-data` Docker volume, so they survive `docker compose down` / `up`. To wipe them, run `docker compose down -v`.

If port 3000 is already in use, pick another host port:

```bash
HOST_PORT=3080 docker compose up --build -d
```

Without Compose:

```bash
docker build -t animal-picture-app .
docker run -d -p 3000:3000 -v animal-pictures:/data animal-picture-app
```

## API

| Method | Path                                  | Description                                                                                                   |
| ------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/pictures`                       | Fetch and save pictures. Body: `{"animal": "cat" \| "dog" \| "bear", "count": 1-10}` (`count` defaults to 1). |
| `GET`  | `/api/pictures/{animal}/latest`       | Metadata of the most recently saved picture of that animal.                                                   |
| `GET`  | `/api/pictures/{animal}/latest/image` | The latest picture's image bytes.                                                                             |
| `GET`  | `/api/pictures/{id}/image`            | Image bytes of a saved picture.                                                                               |
| `GET`  | `/health`                             | `200` when the service and database are up.                                                                   |

### Examples

```bash
# Fetch and save 3 bear pictures
curl -X POST http://localhost:3000/api/pictures \
  -H 'Content-Type: application/json' \
  -d '{"animal": "bear", "count": 3}'
```

```json
{
  "pictures": [
    {
      "id": 1,
      "animal": "bear",
      "contentType": "image/jpeg",
      "sizeBytes": 65546,
      "sourceUrl": "https://placebear.com/369/569",
      "createdAt": "2026-12-15T21:58:45.288Z",
      "imageUrl": "/api/pictures/1/image"
    }
  ]
}
```

```bash
# Metadata of the last saved bear
curl http://localhost:3000/api/pictures/bear/latest

# Download the last saved bear picture
curl -o bear.jpg http://localhost:3000/api/pictures/bear/latest/image
```

### Status codes

| Code  | When                                                                                |
| ----- | ----------------------------------------------------------------------------------- |
| `201` | Pictures saved. If some downloads failed, the body also contains an `errors` array. |
| `400` | Invalid animal, count or ID, or malformed JSON.                                     |
| `404` | No picture of that animal saved yet, or unknown ID.                                 |
| `502` | Every upstream download failed (the upstream API is down).                          |
| `503` | Health check: database unreachable.                                                 |

## Configuration

Set these as environment variables (in `docker-compose.yml` they can also be passed from your shell).

| Variable              | Default                                              | Description                                                                                 |
| --------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `PORT`                | `3000`                                               | Port the server listens on (inside the container).                                          |
| `HOST_PORT`           | `3000`                                               | Compose only: host port mapped to the container.                                            |
| `DB_PATH`             | `./data/pictures.db` (`/data/pictures.db` in Docker) | SQLite database file.                                                                       |
| `MAX_COUNT`           | `10`                                                 | Maximum pictures per request.                                                               |
| `UPSTREAM_TIMEOUT_MS` | `10000`                                              | Timeout per upstream request (one retry on failure).                                        |
| `PROVIDER_MODE`       | `real`                                               | `fake` serves generated sample images without network access (for tests and offline demos). |
| `LOG_LEVEL`           | `info`                                               | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`.                             |

## Local development

Requirements: Node.js 24 (see `.nvmrc`; Node ≥ 22 works).

```bash
npm install
npm run dev            # start with auto-reload on http://localhost:3000
npm test               # unit + integration tests (no network needed)
npm run test:e2e       # Playwright browser tests (no network needed, see below)
npm run lint           # ESLint
npm run typecheck      # TypeScript type check
npm run build          # compile to dist/
npm start              # run the compiled build
```

Run offline with generated sample images:

```bash
PROVIDER_MODE=fake npm run dev
```

### End-to-end tests

The Playwright tests start the app with `PROVIDER_MODE=fake` and an in-memory database, then drive the UI in Chromium. Install the browser once before the first run:

```bash
npx playwright install chromium
npm run test:e2e
```

## Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request:

1. **Lint, build & test:** ESLint, Prettier check, type check, build, unit/integration tests, then Playwright E2E tests. The Playwright report is uploaded if they fail.
2. **Docker build & smoke test:** builds the image with `docker compose`, waits for the container to be healthy, calls the API, and checks that data survives a restart.

## Project structure

```
src/
  server.ts            entry point: wires config, DB, providers, app
  app.ts               Express app factory (used by tests without a port)
  openapi.ts           OpenAPI spec served at /api/docs
  config.ts            env var parsing and validation
  routes/              HTTP endpoints (pictures, health)
  services/            fetch-and-save logic with limited concurrency
  providers/           upstream image APIs (real + fake), timeouts/retries/validation
  db/                  SQLite connection, migrations, repository
tests/
  unit/                providers, repository, concurrency, config
  integration/         HTTP endpoints via supertest + in-memory SQLite
e2e/                   Playwright UI tests
public/                simple UI (plain HTML + JS, no build step)
.github/workflows/     CI pipeline
docs/PRD.md            product requirements and design decisions
```

## Design notes

- **Embedded SQLite** (`better-sqlite3`) keeps the app self-contained: no external database to set up. The database file lives on a Docker volume.
- **Providers sit behind a small interface**, so a broken upstream can be swapped without touching anything else.
- **Upstream safety:** the app only calls a fixed list of URLs. Upstream responses must be JPEG/PNG/GIF/WebP and at most 5 MB. Image responses carry `nosniff` and a restrictive CSP.
- **Tests never hit the network:** providers take an injectable `fetch`, and the API tests use stub providers.
