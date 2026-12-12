# DepScope

[![CI](https://github.com/Aviraldimri/depscope/actions/workflows/ci.yml/badge.svg)](https://github.com/Aviraldimri/depscope/actions/workflows/ci.yml)

**Dependency health tracking for Node.js projects.** Paste a `package.json` and DepScope checks every dependency against the npm registry, scores its health, tells you what to fix first, and tracks the score over time.

Built with the MERN stack (MongoDB, Express, React, Node.js) using the Code0 VS Code extension.

![Project page](docs/screenshots/project.png)

## The problem

Node.js projects quietly rot. Packages fall several major versions behind, get deprecated, or stop being maintained, and nobody notices until an upgrade becomes a painful, risky migration.

The existing tools each cover one slice:

- `npm outdated` shows version lag, but only on one machine, for one project, at one moment. It keeps no history and doesn't prioritise anything.
- `npm audit` covers known security vulnerabilities, not maintenance health. A package can have zero CVEs and still be abandoned or deprecated.

So a team can't easily answer: **How healthy are our dependencies? What should we upgrade first? Are we getting better or worse?**

## The approach

1. **Scan:** Paste or upload a `package.json`. DepScope reads `dependencies` and `devDependencies`, and skips entries that aren't on npm (`git+`, `file:`, `workspace:`, URLs) with a clear reason instead of failing.
2. **Resolve:** For each package it fetches registry metadata, works out which version the declared range actually allows (`semver.maxSatisfying`), and compares that with the latest release.
3. **Score:** Each dependency gets a 0–100 health score from an explainable formula (below). The project score is a weighted average where production dependencies count double. Grades A–F.
4. **Prioritise:** A "Fix first" list shows the five weakest dependencies, the exact upgrade command and how risky the upgrade is.
5. **Track:** Every scan is saved, so each project has a score history chart.

### Scoring rules

Each dependency starts at **100**:

| Rule | Points |
|---|---|
| Patch version behind | −5 |
| Minor version behind | −15 |
| Major version behind | −40, and −10 for each extra major |
| No release for over 1 year / over 2 years | −10 / −25 |
| Unpinned range (`*` or `latest`) | −10 |
| Deprecated on npm | score becomes **0** |
| Range matches no published version | reported as an error, not scored |

Grades: **A** ≥ 90, **B** ≥ 75, **C** ≥ 60, **D** ≥ 40, **F** below 40.

### Engineering decisions

- **Registry cache in MongoDB with a TTL index:** repeated scans are fast and don't hammer the public registry; MongoDB deletes stale entries automatically after `CACHE_TTL_HOURS`.
- **Batched lookups with a timeout:** packages are fetched five at a time with `Promise.allSettled` and `AbortSignal.timeout`, so a slow or missing package marks that one dependency as an error instead of failing the whole scan.
- **Pure, unit-tested core:** parsing, semver classification and scoring are plain functions with no I/O, so they're tested without network access.
- **Ownership on every query:** projects and scans are always looked up together with the logged-in user; another user's project returns the same 404 as a missing one.

## Features

- Register / log in (JWT, bcrypt-hashed passwords)
- Create, edit and delete projects
- Scan a pasted or uploaded `package.json`
- Health grade, score and summary counts (up to date, patch/minor/major behind, deprecated, stale, skipped)
- Fix-first list with copy-to-clipboard `npm install` commands (`-D` for dev dependencies)
- Dependency table with filters: All / Major / Deprecated / Stale / Skipped
- Score history line chart
- Loading, empty and error states throughout; responsive layout

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Axios, Recharts, plain CSS |
| Backend | Node.js, Express 5, Mongoose, jsonwebtoken, bcryptjs, semver |
| Database | MongoDB Atlas |
| Testing | Jest, Supertest, mongodb-memory-server |
| CI | GitHub Actions |
| AI tool | Code0 VS Code extension |

## Architecture

```mermaid
flowchart LR
  U[User] --> R[React app<br/>Vite, port 5173]
  R -- "/api (JWT)" --> E[Express API<br/>port 5000]
  E --> A[Auth routes]
  E --> P[Project routes]
  E --> S[Scan routes]
  S --> PJ[parsePackageJson]
  S --> RC[registryClient]
  S --> SC[scoring]
  RC -- cache hit --> DB[(MongoDB Atlas)]
  RC -- cache miss --> NPM[npm registry]
  A --> DB
  P --> DB
  S --> DB
```

**One scan, end to end:** React sends the `package.json` text → the scan route checks the project belongs to the user → `parsePackageJson` validates it and lists the dependencies → `registryClient` gets each package's data (cache first, then npm) → `scoring` grades each dependency and the project → the Scan is saved → React shows the grade, fix-first list, table and history.

### Project structure

```
depscope/
├── server/
│   ├── src/
│   │   ├── config/db.js              MongoDB connection
│   │   ├── models/                   User, Project, Scan, PackageCache
│   │   ├── middleware/               auth (protect), errorHandler
│   │   ├── controllers/              auth, project, scan
│   │   ├── routes/                   /api/auth, /api/projects, /api/scans
│   │   ├── services/registryClient.js
│   │   └── utils/                    parsePackageJson, scoring, token, ApiError
│   └── tests/                        Jest + Supertest suites
├── client/
│   └── src/
│       ├── api/client.js             Axios instance (adds the JWT)
│       ├── context/AuthContext.jsx
│       ├── pages/                    Home, Login, Register, Dashboard, ProjectPage, NotFound
│       ├── components/               GradeBadge, ScanForm, FixFirstList, DependencyTable, ...
│       └── utils/
├── .github/workflows/ci.yml
└── CODE0_LOG.md
```

### API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create an account, returns a token |
| POST | `/api/auth/login` | Log in, returns a token |
| GET | `/api/auth/me` | Current user |
| GET / POST | `/api/projects` | List my projects (with latest score) / create one |
| GET / PATCH / DELETE | `/api/projects/:id` | One project; delete also removes its scans |
| POST | `/api/projects/:id/scans` | Run a scan. Body: `{ "packageJson": "<text>" }` |
| GET | `/api/projects/:id/scans` | Score history |
| GET | `/api/scans/:id` | One full scan |

All project and scan routes need `Authorization: Bearer <token>`. Errors always use one shape: `{ "success": false, "message": "...", "errors": [...] }`.

## Setup and installation

**Requirements:** Node.js 20+, a MongoDB Atlas cluster (the free tier works) or a local MongoDB.

```bash
git clone https://github.com/Aviraldimri/depscope.git
cd depscope

# backend
cd server
cp .env.example .env     # Windows: copy .env.example .env
# edit .env: set MONGO_URI and a long random JWT_SECRET
npm install
npm run dev              # http://localhost:5000

# frontend (new terminal)
cd client
npm install
npm run dev              # http://localhost:5173
```

Notes for `MONGO_URI`:
- URL-encode special characters in the password (`@` → `%40`, `#` → `%23`).
- Add your IP address in Atlas → Network Access.
- If you see `querySrv ECONNREFUSED`, your DNS is refusing SRV lookups; the server uses public DNS by default, and you can change it with `DNS_SERVERS` in `.env`.

## Running tests

```bash
cd server
npm test
```

Test suites cover auth, the package.json parser, the registry client (with a mocked `fetch`), every scoring rule, and the project and scan routes (with the registry mocked). They use an in-memory MongoDB, so no database or network is needed. GitHub Actions runs them, plus a client build, on every push.

## Screenshots

These were taken with sample scan data.

| Landing page | Dashboard |
|---|---|
| ![Landing page](docs/screenshots/landing.png) | ![Dashboard](docs/screenshots/dashboard.png) |

## AI development experience (Code0)

I built DepScope with the **Code0** VS Code extension, running the Claude agent, with "asks first" turned on, so Code0 wrote a plan for every task and nothing was built until I had read and approved it. I split the project into small phases (models, auth, parser, registry and scoring, API, frontend, CI) and reviewed, tested and committed each one before moving on.

Five tasks where Code0 helped, and what I verified myself:

1. **Data models and auth.** Code0 designed the Mongoose models and the JWT flow. I checked that the unique index is on user + name, asked why scan results are embedded rather than stored separately (they are always read together with their scan), and confirmed with tests and manual requests that the password hash is never returned.
2. **package.json parser.** Code0 wrote the parser and its tests. I checked the edge cases: non-object JSON such as `[]`, empty dependency lists, and non-npm sources like `git+` and `file:`.
3. **npm registry client and scoring engine.** Code0 implemented caching, timeouts and batched lookups, plus the scoring formula. While reviewing the results I found that a range matching no published version was scoring a perfect 100, and had it reported as an error instead.
4. **API routes and security review.** Code0 built the project and scan routes and ran a security review: ownership checks, a whitelist of editable fields, and identical 404s for other users' data. I checked those behaviours and the cascade delete.
5. **React frontend.** Code0 built the pages and components. I checked every page in a browser. Code0 also flagged that recharts 2.x is unmaintained and that npm reports vulnerabilities in the client dependencies, which is exactly the kind of problem DepScope is meant to surface.

The full log, including the Atlas connection problems I debugged myself, is in [CODE0_LOG.md](CODE0_LOG.md).

## Known limitations

- **Reads `package.json`, not the lockfile:** the "resolved" version is the highest version the range allows today, which can differ from what is actually installed.
- **Public npm registry only:** private registries and scoped packages behind authentication aren't supported.
- **Maintenance health, not security:** DepScope doesn't check CVEs; use it alongside `npm audit`.
- **Full registry documents:** the client downloads the full metadata for each package (often several MB for popular ones). The cache softens this, but an abbreviated-metadata request would be lighter.
- **Client dependencies:** recharts 2.x is no longer maintained and `npm audit` reports 4 vulnerabilities in the client's dependency tree. Upgrading to recharts 3 is the next step.
- **Token storage:** the JWT is kept in `localStorage` for simplicity; an httpOnly cookie would be safer against XSS.
- **No rate limiting** on login and scan endpoints yet.

## Future improvements

- Scan straight from a GitHub repository URL, and re-scan on a schedule
- Read `package-lock.json` for the exact installed versions
- A GitHub Action that fails a pull request when the grade drops
- Compare two scans to show exactly what changed
