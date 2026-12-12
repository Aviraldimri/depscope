# Fix scoring.js for unresolved ranges (status error, score null); add projects CRUD (/api/projects, protected, scoped to req.user, delete cascades scans); add scans (POST /api/projects/:id/scans with fixFirst, GET /api/projects/:id/scans history, GET /api/scans/:id); mount in app.js; Supertest tests in tests/projects.test.js and tests/scans.test.js with jest.mock registryClient. Keep code simple for a student developer.

Plan: `6b1cdcdacefa7ecc436697cf`
Repositories: aviraldimri/depscope

## Tasks

- [x] Scoring fix for unmatched ranges
- [x] Project controller and routes
- [ ] Scan controller and routes
- [ ] Tests
- [ ] Security review

---

Written by code0 when the plan was approved. The plan itself lives outside this
repository — see `~/.code0/plans/` — because a plan can span repositories and is
not a source file. This note is the thread back to it.
