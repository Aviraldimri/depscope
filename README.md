# DepScope

[![CI](https://github.com/Aviraldimri/depscope/actions/workflows/ci.yml/badge.svg)](https://github.com/Aviraldimri/depscope/actions/workflows/ci.yml)

**Dependency health tracking for Node.js projects.** Paste a `package.json` and DepScope checks every dependency against the npm registry, scores its health, tells you what to fix first, and tracks the score over time.

Built with the MERN stack (MongoDB, Express, React, Node.js) using the Code0 VS Code extension, as the technical assessment for the Software Developer Intern role at Frigga Cloud.

![Project page](docs/screenshots/project.png)

## Why I built this

Every Node.js project I've worked on has the same quiet problem: dependencies drift out of date and nobody notices until something breaks. It even happened while building this one: `npm install` on the client warned that recharts 2.x is no longer maintained and reported 4 vulnerabilities. I wanted one place that tells me how far behind a project is, what to fix first, and whether it's getting better over time. DepScope is that tool.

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

## User workflows

1. **Sign up / log in**: register with name, email and password; the app keeps you logged in with a JWT.
2. **Create a project**: one project per app or repository (name, optional description and repo link).
3. **Scan it**: paste or upload `package.json` and press Scan. Results appear in a couple of seconds.
4. **Act on it**: read the grade, copy the commands from the Fix-first list, filter the table to see majors, deprecated or stale packages.
5. **Re-scan later**: after upgrading, scan again; the history chart shows whether the score went up.
6. **Manage projects**: rename, edit or delete projects from the dashboard (deleting also removes their scans).

## Validation and error handling

- **One error format everywhere**: every error goes through a central `errorHandler` and comes back as `{ success: false, message, errors? }`, so the frontend can always show a readable message.
- **Input validation**: required fields, email format, password length (8–72 bytes), URL format for repo links, and string-only fields so query operators like `{ "$ne": null }` can't reach MongoDB.
- **package.json checks**: invalid JSON, JSON that isn't an object, no dependencies, and more than 200 dependencies all return a clear 400.
- **Registry failures don't break a scan**: a timeout, a 404 or a range that matches no published version marks only that dependency as an error.
- **Ownership**: another user's project or scan returns 404, the same as one that doesn't exist.
- **Status codes**: 400 invalid input, 401 not logged in or bad token, 404 not found, 409 duplicate (email or project name), 500 unexpected.
- **Frontend**: forms validate before sending, and every page has loading, empty and error states.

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

## Testing and debugging

```bash
cd server
npm test
```

**Automated tests: 140 tests in 7 suites, all passing** (locally and in GitHub Actions on every push):

| Suite | What it checks |
|---|---|
| `auth.test.js` | register, login, `/me`, duplicate email, wrong password, missing/expired/forged tokens |
| `parsePackageJson.test.js` | invalid JSON, empty files, skip rules (`git+`, `file:`, `workspace:`, URLs), dependency limit |
| `registryClient.test.js` | cache hits and misses, scoped names, 404s, timeouts, one failure not stopping a batch (mocked `fetch`) |
| `scoring.test.js` | every penalty rule, deprecation, grade boundaries, weighted project score |
| `projects.test.js` | CRUD, ownership (another user gets 404), editable-field whitelist, cascade delete |
| `scans.test.js` | full scan flow with the registry mocked, fix-first list (including what's left out of it), history, scan access rules |
| `health.test.js` | health route and 404 format |

The tests use an in-memory MongoDB and a mocked registry, so they need no database or network.

**Manual end-to-end check** against MongoDB Atlas and the real npm registry, with a sample `package.json` (express 4, request, semver, lodash 4.17.0, left-pad `*`, @types/node 18, a `file:` dependency and jest):

- Register → 201, same email again → 409, wrong password → 401, no token → 401
- Scan → 201, grade **D (42/100)**: express and jest flagged as one major behind, @types/node eight majors behind, `request` and `left-pad` flagged as deprecated, the `file:` dependency skipped with a reason
- A range matching no published version (`^99.0.0`) → reported as an error, not scored
- Second scan of the same file: **~1.9 s → ~0.5 s** thanks to the MongoDB cache
- Invalid JSON → 400 with a readable message; deleting the project → its scans return 404

**Bugs found and fixed along the way:**

- A version range that matched no published version scored a perfect 100 (nothing was being subtracted). It's now reported as an error and left out of the average.
- The fix-first list included packages that were already on their latest version and had only lost points for being old (for example `bcryptjs`), along with a pointless `npm install ...@latest` command. Found while scanning DepScope's own server; the list now shows only packages with a newer version or that are deprecated, and a deprecated package that has nothing newer gets a "find a replacement" note with no command.
- A scan where every dependency was skipped or failed would have failed to save, because the Scan model requires a score. It now returns a clear 400 instead.
- `querySrv ECONNREFUSED` when connecting to Atlas: my ISP's DNS refused SRV lookups from Node on Windows. The server now uses public DNS servers (configurable with `DNS_SERVERS`).
- `bad auth` / `querySrv ENOTFOUND`: my database password contained `@`, which breaks a connection string. Fixed by URL-encoding it.
- Connection timeouts on a mobile hotspot: carrier-grade NAT changes the public IP between connections, so a single-IP allowlist in Atlas kept blocking me.

## Screenshots

All screenshots are from the app running locally against MongoDB Atlas and the live npm registry, scanning DepScope's own `package.json` files.

**Landing page**

![Landing page](docs/screenshots/landing.png)

**Dashboard**: each project shows its latest grade and score

![Dashboard](docs/screenshots/dashboard.png)

**Scan results**: grade, score and summary counts for the server's dependencies

![Scan results](docs/screenshots/project.png)

**Fix-first list**: the upgrades that matter most, with copyable install commands (`-D` for dev dependencies)

![Fix-first list](docs/screenshots/fix-first.png)

**Dependency table**: resolved vs latest version, update type, score and notes, with filters

![Dependency table](docs/screenshots/dependency-table.png)

**Score history**: the frontend scored C (64) before upgrading its dependencies and A (93) after

![Score history](docs/screenshots/score-history.png)

**Validation**: invalid input gets a clear message instead of a crash

![Validation error](docs/screenshots/validation-error.png)

## AI development experience (Code0)

I built DepScope with the **Code0** VS Code extension (Code-Zero agent, Claude as the provider) with "asks first" turned on. For every task Code0 first wrote a plan, and nothing was built until I had read and approved it. That turned out to be the most useful part: reading the plan before any code existed made me think about the design, and more than once the plan made me ask a "why" question before approving.

I split the project into small phases (models, auth, parser, registry and scoring, API, frontend, CI) and tested and committed each one before starting the next. I also asked Code0 to keep the code simple and explain each file in a few bullet points, so I could follow and defend every part of it.

What worked well: planning, tracing how a change touches the rest of the codebase, writing thorough tests, and its security review, which caught things I wouldn't have thought to check. What I still had to do myself: decide the scope and scoring rules, check the results against real behaviour, and debug the environment problems (Atlas DNS, the password encoding, the IP allowlist), which no amount of code generation would have found.

### Five development activities with Code0

**1. Data models and authentication**
- **How Code0 helped:** From my description of the app, Code0 planned and wrote the four Mongoose models (User, Project, Scan, PackageCache) and the JWT auth flow: register, login, `/me` and a `protect` middleware, plus 28 auth tests. It also added hardening I hadn't asked for, such as returning the same error for an unknown email and a wrong password.
- **What I verified myself:** That the unique index is on user + name (not name alone, which would stop two users from both having a project called "api"). I asked why scan results are embedded inside the Scan document rather than stored separately (they are always read together with their scan and never change). I ran the tests and checked by hand that duplicate emails return 409, missing tokens 401, and that the password is stored as a bcrypt hash and never returned.
- **Outcome:** Models and auth were finished in one sitting with 37 passing tests, and I understood the reasoning behind each design choice.

**2. package.json parser**
- **How Code0 helped:** Wrote `parsePackageJson.js` (validation, prod/dev split, skip rules) and 21 unit tests from a short list of rules I gave it.
- **What I verified myself:** The edge cases: JSON that parses but isn't an object (`[]`, `null`), files with no dependencies, non-npm sources (`git+`, `file:`, `workspace:`, URLs) being skipped with a reason, and the dependency limit being read from `.env`.
- **Outcome:** A small, pure function that I can explain line by line, covered by 21 tests.

**3. npm registry client and scoring engine**
- **How Code0 helped:** Implemented the registry client (MongoDB cache first, `AbortSignal` timeout, batches of five with `Promise.allSettled`, scoped-name encoding) and the scoring engine (semver resolution, penalty rules, weighted A–F grade), with tests that use a mocked `fetch`.
- **What I verified myself:** I reviewed the plan before approving it and ran the 26 scoring tests. While reading the results I noticed a gap: a version range that matches no published version was scoring a perfect 100, because nothing was being subtracted. I had it reported as an error in the next task.
- **Outcome:** The core of the app worked and was fully unit-tested, and I caught a real scoring bug before it reached users.

**4. API routes and security review**
- **How Code0 helped:** Built the project CRUD and scan routes, the fix-first list with install commands, and the scoring fix from task 3, then ran its own security review: ownership checks on every query, a whitelist of editable fields, and identical 404s for other users' data.
- **What I verified myself:** That another user's project returns 404, that only name, description and repo URL can be changed, and that deleting a project removes its scans. I then ran a real end-to-end scan against MongoDB Atlas and the live npm registry. A second scan of the same file dropped from about 1.9 s to 0.5 s, which confirmed the cache works.
- **Outcome:** A secure, working API, and the full test suite passing in CI.

**5. React frontend**
- **How Code0 helped:** Built the landing page, auth pages, dashboard and project page as 6 pages and 17 small components, with plain CSS and loading, empty and error states.
- **What I verified myself:** I clicked through the whole app on localhost (register, create a project, scan, filters, re-scan, history chart) with no console errors. Code0 flagged that recharts 2.x is unmaintained and that npm reports 4 vulnerabilities in the client. I checked this by scanning DepScope's own `client/package.json` in DepScope, which graded it C with six packages a major behind.
- **Outcome:** A complete, responsive frontend, and a nice proof that the tool solves a real problem, since it found issues in its own code.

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
