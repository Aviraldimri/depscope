# Code0 usage log

Every feature in DepScope was planned and built through the Code0 VS Code extension (agent: Code-Zero, provider: Claude), with "asks first" on so that each plan was reviewed and approved before any code was written.

| # | Date | What I asked Code0 | What it produced | What I checked/changed myself | Outcome |
|---|------|--------------------|------------------|-------------------------------|---------|
| 1 | 11 Dec | Create Project, Scan and PackageCache Mongoose models | 3 models: unique index on user+name, dependency results embedded in Scan, TTL index on the cache | Checked the unique index is on user+name (not name alone); asked why results are embedded instead of a separate collection | Models done |
| 2 | 11 Dec | Add JWT auth (User model, protect middleware, register/login/me) with Jest + Supertest tests | Auth with hashed passwords hidden from responses, same error for wrong email or password, 28 auth tests | Ran npm test (37/37 pass); reviewed why the password is never returned and why login errors are identical | Auth done |
| 3 | 12 Dec | Write a package.json parser with tests | parsePackageJson.js (invalid JSON, empty, skip rules for git/file/workspace/URL, dependency limit) and 21 Jest tests | Checked non-object JSON like [] is rejected and the limit reads from .env at call time; all tests pass | Parser done |
| 4 | 12 Dec | Build the npm registry client (cache, timeout, batching) and the scoring engine | registryClient.js (PackageCache first, AbortSignal timeout, batches of 5 with Promise.allSettled, scoped-name encoding) and scoring.js (semver resolution, penalties, weighted grade A–F) with tests | Reviewed and approved the plan; ran the 26 scoring tests; found that a range matching no published version scored 100, and asked for that to be fixed in the next task | Core engine done |
| 5 | 12 Dec | Add project CRUD and scan API routes, plus the scoring fix | projectController, scanController and routes; fixFirst list with install commands; unmatched ranges now reported as errors; Code0 ran a security review (ownership checks, field whitelisting) | Approved the plan after reading it; checked other users' projects return 404 and that deleting a project removes its scans; 61 non-database tests pass | API done |
| 6 | 12 Dec | Build the React frontend (landing page, auth, dashboard, project page with scan, fix-first list, table filters, history chart) | 6 pages, 17 small components, AuthContext and ProtectedRoute, plain CSS with variables | Built the client and checked every page in a browser with no console errors; noted Code0's warning that recharts 2.x is unmaintained and npm audit reports 4 vulnerabilities (listed under Known limitations) | Frontend done |
| 7 | 12 Dec | Add a GitHub Actions CI workflow | .github/workflows/ci.yml: Node 20 with npm cache, server npm ci + npm test, client npm ci + build | Validated the YAML and checked each step matches the local commands | CI done |

## Fixed by hand (outside Code0)

- **Fix-first list showing packages with nothing to upgrade**: while scanning DepScope's own server I noticed `bcryptjs` in the fix-first list with an `npm install bcryptjs@latest` command, even though it was already on its latest version and had only lost points for its age. I changed the filter on both the server (`scanController.js`) and the client (`utils/fixFirst.js`) to keep only packages with a newer version or that are deprecated, hid the command when there's nothing newer to install, and added a test for it.

## Environment problems I ran into (outside Code0)

- **`querySrv ECONNREFUSED`** when connecting to MongoDB Atlas: the ISP's DNS refused SRV lookups from Node on Windows. Fixed by pointing Node at public DNS servers in `server.js` (configurable with `DNS_SERVERS`).
- **`bad auth` / `querySrv ENOTFOUND _mongodb._tcp.12345`**: the database password contained `@`, which splits a connection string. Fixed by URL-encoding it (`@` → `%40`).
- **Atlas IP allowlist**: the server stopped connecting after changing networks; added the new IP to the Atlas access list.
