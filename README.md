# DepScope

**Dependency health tracking for Node.js projects.** Paste a `package.json` and DepScope checks every dependency against the npm registry, scores its health, tells you what to fix first, and tracks the score over time.

> Work in progress: sections marked *(to do)* are filled in as features are finished.

## The problem

Node.js projects quietly rot. Packages fall several major versions behind, get deprecated, or stop being maintained, and nobody notices until an upgrade becomes a painful, risky migration.

The existing tools each cover one slice:

- `npm outdated` shows version lag, but only on one machine, for one project, at one moment. It keeps no history and doesn't prioritise anything.
- `npm audit` covers known security vulnerabilities, not maintenance health. A package can have zero CVEs and still be abandoned or deprecated.

So a team can't easily answer: **How healthy are our dependencies? What should we upgrade first? Are we getting better or worse?**

## The approach

1. **Scan:** Paste or upload a `package.json`. DepScope reads `dependencies` and `devDependencies`, and skips entries that aren't on npm (`git+`, `file:`, `workspace:`) with a clear reason instead of failing.
2. **Resolve:** For each package it fetches registry metadata, works out which version the declared range actually allows (semver), and compares that with the latest release.
3. **Score:** Each dependency gets a 0–100 health score from an explainable formula: how far behind it is (patch / minor / major), whether it's deprecated, how long since its last release, and whether its range is unpinned. Project score = weighted average (production dependencies count double). Grades A–F.
4. **Prioritise:** A "Fix first" list ranks problems by impact and shows the upgrade command and its risk (patch = safe, major = read the changelog).
5. **Track:** Every scan is saved, so each project has a score history and you can see whether things are improving.

### Engineering decisions

- **Registry cache in MongoDB with a TTL index:** repeated scans are fast and don't hammer the public registry.
- **Limited concurrency and timeouts on registry calls:** a slow or missing package marks that dependency "unknown" instead of failing the whole scan.
- **Pure, unit-tested core:** parsing, semver classification and scoring are plain functions with no I/O, so they're fully testable without network access.

## Features *(to do)*
## Tech stack
MongoDB · Express.js · React (Vite) · Node.js · semver · Jest + Supertest

## Architecture *(to do)*

## Setup and installation

```bash
# backend
cd server
copy .env.example .env   # Windows (macOS/Linux: cp). Then set MONGO_URI and JWT_SECRET
npm install
npm run dev              # http://localhost:5000

# frontend (new terminal)
cd client
npm install
npm run dev              # http://localhost:5173
```

## Running tests
```bash
cd server && npm test
```

## Screenshots / demo *(to do)*
## AI development experience (Code0) *(to do: see CODE0_LOG.md)*
## Known limitations *(to do)*
