# PRD: Animal Picture App

|                  |                  |
| ---------------- | ---------------- |
| **Status**       | Approved v1.0    |
| **Last updated** | 2026-12-15       |
| **Owner**        | Mamizo Ravaloson |

---

## 1. Summary

The Animal Picture App is a small, containerized TypeScript microservice. It fetches random pictures of **cats, dogs or bears** from public image APIs, stores them in a database that ships with the app, and serves them back through a REST API and a minimal web UI.

## 2. Goals and non-goals

### Goals

- **G1:** A REST endpoint to fetch _N_ pictures of a given animal and save them.
- **G2:** A REST endpoint to return the most recently saved picture of a given animal.
- **G3:** The app runs anywhere Docker runs with one command. It needs no local database, Node.js or other setup.
- **G4:** The build is portable and reproducible through a standard build tool (npm + `tsc`, a multi-stage Docker build).
- **G5:** A README that explains how to run, test and use the app.
- **Bonus B1:** Automated tests (unit + integration).
- **Bonus B2:** A simple UI to request and view pictures.

### Non-goals

- Authentication, user accounts or multi-tenancy.
- Horizontal scaling, CDN or image resizing.
- Polished UI design. "No fancy CSS needed."
- Animals other than cat, dog and bear. The design should make adding one easy, but it is out of scope.

## 3. Users and use cases

| User                             | Use case                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| API consumer (developer, script) | `POST` a request for 3 dog pictures and get back their IDs and metadata.                                     |
| API consumer                     | `GET` the latest bear picture to display it somewhere.                                                       |
| Reviewer / evaluator             | Clone the repo, run `docker compose up`, open the browser and try the app in under 2 minutes.                |
| Browser user                     | Pick an animal and a count, click a button, see the pictures. Click "Show latest" to see the last one saved. |

## 4. Upstream image providers (checked 2026-12-15)

| Animal | Provider in the brief   | Status                                                  | Decision                                                                                                                         |
| ------ | ----------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Cat    | `placekitten.com`       | **Down** (HTTP 521)                                     | Use **`https://cataas.com/cat`** ("Cat as a Service", listed in public-apis). Returns a random JPEG on every call.               |
| Dog    | `place.dog/{w}/{h}`     | Works. Returns a random image on every call.            | Use as specified.                                                                                                                |
| Bear   | `placebear.com/{w}/{h}` | Works, but **returns the same image for the same size** | Use as specified, but **pick random width/height** on each call (e.g. 200–600 px) so repeated fetches return different pictures. |

**Design consequences**

1. **Store the image bytes, not only the URL.** These URLs return a different image on each call (or depend on the size requested), so a saved URL would not show the same picture later.
2. **Put providers behind an interface** (`AnimalProvider { fetchImage(): Promise<{ bytes, contentType, sourceUrl }> }`) so one can be swapped without touching the rest of the code. That matters given how unreliable these APIs are.

## 5. Functional requirements

### FR-1: Fetch and save pictures

`POST /api/pictures`

Request body:

```json
{ "animal": "cat" | "dog" | "bear", "count": 1-10 }
```

Behavior:

- Validate the input. `animal` must be one of the three values and `count` must be an integer from 1 to 10 (default 1). Otherwise return `400` with an error message.
- Fetch `count` images from the matching provider, with limited parallelism, a timeout per request (e.g. 10 s) and 1 retry.
- Save each image (bytes + metadata) in the database.
- Return `201` with the saved records (metadata only, no bytes):

```json
{
  "pictures": [
    {
      "id": 42,
      "animal": "dog",
      "contentType": "image/jpeg",
      "sizeBytes": 18234,
      "sourceUrl": "https://place.dog/412/305",
      "createdAt": "2026-12-15T21:00:00.000Z",
      "imageUrl": "/api/pictures/42/image"
    }
  ]
}
```

- **Partial failure:** if some fetches fail, save the ones that succeed and return `201` with those plus an `errors` array. If none succeed, return `502 Bad Gateway`.

### FR-2: Get the latest picture of an animal

`GET /api/pictures/{animal}/latest`

- Returns `200` with the metadata of the most recently saved picture for that animal (same shape as above).
- `404` if no picture of that animal has been saved yet. `400` if the animal is invalid.

### FR-3: Serve image bytes

`GET /api/pictures/{id}/image`: returns the raw image with the stored `Content-Type`. `404` if the ID is unknown.

Convenience endpoint: `GET /api/pictures/{animal}/latest/image` returns the latest image's bytes directly, for use in `<img src>` or `curl -o`.

### FR-4: Health check

`GET /health`: returns `200 {"status":"ok"}` once the DB is reachable. Docker's `HEALTHCHECK` uses it.

### FR-5: Simple UI (bonus)

A static page served at `/`, written in plain HTML and vanilla JS with no build step:

- An animal dropdown, a count input and a **Fetch & save** button. Shows the returned pictures in a grid.
- A **Show latest** button per animal. Shows the latest picture or a "none saved yet" message.
- Visible error and loading states.

### FR-6: API documentation (nice to have)

An OpenAPI 3 spec at `/api/docs` (Swagger UI) so reviewers can try the endpoints.

## 6. Data model

Table `pictures`:

| Column         | Type                                          | Notes                              |
| -------------- | --------------------------------------------- | ---------------------------------- |
| `id`           | INTEGER PK, autoincrement                     |                                    |
| `animal`       | TEXT, NOT NULL, CHECK in (`cat`,`dog`,`bear`) | indexed together with `created_at` |
| `content_type` | TEXT, NOT NULL                                | e.g. `image/jpeg`                  |
| `size_bytes`   | INTEGER, NOT NULL                             |                                    |
| `source_url`   | TEXT, NOT NULL                                | the exact URL fetched              |
| `data`         | BLOB, NOT NULL                                | image bytes                        |
| `created_at`   | TEXT (ISO-8601), NOT NULL                     |                                    |

Index: `(animal, created_at DESC, id DESC)`. The "latest" query sorts by it, with `id` breaking ties between images saved in the same millisecond.

## 7. Technical design

| Concern            | Choice                                                                                                                                        | Rationale                                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language / runtime | **TypeScript** on **Node.js 24 LTS** (`.nvmrc`; works on Node ≥ 22)                                                                           | Required by the brief (JS/TS). Node 24 is the active LTS as of Dec 2026.                                                                                                 |
| HTTP framework     | **Express**                                                                                                                                   | Well known, small, easy to test.                                                                                                                                         |
| Validation         | **zod**                                                                                                                                       | Runtime checks that also produce TypeScript types.                                                                                                                       |
| Upstream HTTP      | Node's built-in `fetch` + `AbortController` for timeouts                                                                                      | No extra dependency.                                                                                                                                                     |
| Database           | **SQLite** (embedded, via `better-sqlite3`), file stored on a Docker volume                                                                   | Ships inside the app with no external setup, as the brief requires. Images are small and traffic is low. A repository interface keeps a later move to Postgres possible. |
| Build tool         | **npm** scripts + `tsc`; `package-lock.json` committed                                                                                        | Reproducible builds, similar to Maven for Java.                                                                                                                          |
| Container          | Multi-stage `Dockerfile` (build on `node:24`, run on `node:24-slim` as a non-root user) + `docker-compose.yml` with a named volume for the DB | One-command startup; data survives restarts.                                                                                                                             |
| Tests              | **Vitest** + **supertest**; providers mocked (e.g. with `nock`/`msw`); SQLite in-memory for tests                                             | Fast, deterministic tests that do not call real APIs.                                                                                                                    |
| E2E tests          | **Playwright** (Chromium only) against the app running with `PROVIDER_MODE=fake`                                                              | Tests the bonus UI end to end, without network calls.                                                                                                                    |
| Lint / format      | ESLint + Prettier                                                                                                                             | Code quality.                                                                                                                                                            |
| CI                 | GitHub Actions: lint → build → test → E2E → docker build → health smoke test                                                                  | Shows the build works on a clean machine.                                                                                                                                |

### Proposed layout

```
src/
  app.ts               # express app factory (makes testing easy)
  server.ts            # entry point
  config.ts            # env vars (PORT, DB_PATH, timeouts)
  routes/pictures.ts
  services/pictureService.ts
  providers/{index,cat,dog,bear}.ts
  db/{connection,pictureRepository,migrations}.ts
public/index.html      # simple UI
tests/{unit,integration}/
e2e/                   # Playwright specs
.github/workflows/ci.yml
Dockerfile
docker-compose.yml
README.md
docs/PRD.md
```

### Configuration (env vars)

`PORT` (default 3000), `DB_PATH` (default `/data/pictures.db`), `UPSTREAM_TIMEOUT_MS` (default 10000), `MAX_COUNT` (default 10), `PROVIDER_MODE` (`real` by default; `fake` serves bundled sample images, for E2E tests and offline demos).

## 8. Non-functional requirements

- **Portability:** `docker compose up --build` is the only setup needed. The image works on both amd64 and arm64 (Apple Silicon).
- **Reliability:** a timeout and a retry on every upstream call. A failing upstream never crashes the service.
- **Security:** input validation; the container runs as a non-root user; a fixed provider allowlist, so requests cannot reach arbitrary URLs (no SSRF); upstream responses with a non-image content type are rejected; a size cap per image (e.g. 5 MB).
- **Observability:** structured JSON logs (e.g. `pino`) with request IDs and timings for upstream calls.
- **Performance:** a 10-picture request finishes in about 5 s or less under normal upstream latency.

## 9. Testing strategy

| Level                    | Coverage                                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                     | Input validation, provider URL building (random sizes for bears), the repository's "latest" query and tie-breaking.                                   |
| Integration              | `POST` → `GET latest` → `GET image` against the real Express app + in-memory SQLite + mocked upstreams. Error cases: 400, 404, partial failure, 502.  |
| E2E (Playwright)         | UI: fetch N pictures → N images shown; "Show latest" → image shown; "none saved yet" message on an empty DB; validation error shown.                  |
| Smoke (optional, manual) | A script that calls the running container with real APIs. Not part of the default test run, so the build never fails because of a third-party outage. |

## 10. Acceptance criteria

1. On a clean machine with Docker, `docker compose up --build` starts the app and `GET /health` returns 200.
2. `POST /api/pictures {"animal":"bear","count":3}` returns 3 records, and the 3 images are different.
3. `GET /api/pictures/bear/latest` then returns the last of those 3.
4. `GET /api/pictures/cat/latest` on an empty DB returns 404.
5. Invalid input (`animal: "fish"`, `count: 0`, `count: 50`) returns 400.
6. Data is still there after `docker compose down && docker compose up`.
7. `npm test` and `npm run test:e2e` pass without network access.
8. The UI at `http://localhost:3000/` can fetch pictures and show the latest one.
9. Following the README alone is enough to run the app and the tests.
10. The GitHub Actions CI workflow passes on the main branch.

## 11. Milestones

1. **M1:** Project scaffold (TS, lint, Vitest, the express app factory, health check).
2. **M2:** Providers + DB + the 3 picture endpoints, with tests.
3. **M3:** Dockerfile + docker-compose + README.
4. **M4 (bonus):** UI, Playwright E2E tests, OpenAPI docs, GitHub Actions CI workflow.

## 12. Risks

| Risk                                                  | Mitigation                                                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Upstream API goes down (placekitten already has)      | Provider interface + env-configurable base URLs; alternatives documented (e.g. `random.dog`, `dog.ceo`).                              |
| `better-sqlite3` native build fails on some platforms | It ships prebuilt binaries for common platforms. The Docker build stage compiles it inside the container, so the host never needs to. |
| SQLite BLOBs make the DB grow without limit           | Acceptable at this scale. A retention limit could be added later.                                                                     |

## 13. Decisions

| #   | Topic                    | Decision                                                                                                                                           | Notes                                                                                                                                                                                           |
| --- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Database                 | **Embedded SQLite** (`better-sqlite3`) on a Docker volume                                                                                          | Hosted Supabase was considered and rejected. It is not shipped with the app (the brief requires an embedded DB or docker compose), it needs shared keys, and free projects pause when inactive. |
| D2  | Image storage            | **BLOB in the DB**                                                                                                                                 | Self-contained. Supabase Storage / a file volume were rejected for the same portability reasons.                                                                                                |
| D3  | Framework                | **Express**                                                                                                                                        |                                                                                                                                                                                                 |
| D4  | Max pictures per request | **10**                                                                                                                                             | Configurable via `MAX_COUNT`.                                                                                                                                                                   |
| D5  | CI                       | **GitHub Actions** on every push/PR: install → lint → build → unit/integration tests → Playwright E2E → Docker build → container health smoke test | Shows the build works on a clean machine.                                                                                                                                                       |
| D6  | E2E tests                | **Playwright**, a few UI tests in a separate `npm run test:e2e`                                                                                    | The server runs with `PROVIDER_MODE=fake` so E2E tests never call the real APIs.                                                                                                                |

No open questions remain.
