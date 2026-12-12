# Code0 usage log (for the README)

Add one entry each time you use Code0 for something real.

| # | Date | What I asked Code0 | What it produced | What I checked/changed myself | Outcome |
|---|------|--------------------|------------------|-------------------------------|---------|
| 1 | 11 Dec | Create Project, Scan and PackageCache Mongoose models | 3 models: unique index on user+name, dependency results embedded in Scan, TTL index on the cache | Checked the unique index is on user+name (not name alone); asked why results are embedded instead of a separate collection | Models done |
| 2 | 11 Dec | Add JWT auth (User model, protect middleware, register/login/me) with Jest + Supertest tests | Auth with hashed passwords hidden from responses, same error for wrong email or password, 28 auth tests | Ran npm test (37/37 pass); reviewed why the password is never returned and why login errors are identical | Auth done |
| 3 | 12 Dec | Write a package.json parser with tests | parsePackageJson.js (invalid JSON, empty, skip rules for git/file/workspace/URL, dependency limit) and 21 Jest tests | Checked non-object JSON like [] is rejected and the limit reads from .env at call time; all tests pass | Parser done |
