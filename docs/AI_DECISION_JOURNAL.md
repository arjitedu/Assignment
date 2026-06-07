# AI Decision Journal
**Assignment:** Order Processing — Lead SDET | **Author:** Akshay Deore | **Date:** 2026-06-07  
**Location:** `Assignment/docs/AI_DECISION_JOURNAL.md`

**Related deliverables:**
| What | Where |
|---|---|
| Test strategy | `Assignment/docs/TEST_STRATEGY.md` |
| Bug report | `Assignment/docs/BUG_REPORT.md` |
| All test specs | `Assignment/tests/specs/` |
| CI pipeline | `Assignment/.github/workflows/ci.yml` |
| Dashboard | `Assignment/dashboard/server.js` + `dashboard/public/index.html` |
| Run scripts | `Assignment/run-ui.sh`, `run-api.sh`, `run-all.sh` |

---

## Overview

This journal documents how AI tooling was used across this assignment. Every prompt listed below was consequential — it either unlocked a significant deliverable, prevented a major mistake, or shaped a decision I had to defend. Where AI was wrong, I caught it. What I did not delegate is equally important to document.

---

## The 10 Most Consequential Prompts

---

### 1. Static Bug Discovery — Constraint-Driven Source Analysis

**The actual prompt I used:**
> *"You have access to these source files: [pasted all backend and frontend files]. Your job is a static analysis pass only. Produce a numbered list of bugs. Rules: (1) Only report a bug if you can point to a specific line of code and explain why it is wrong from first principles. (2) Do not report 'potential issues', 'missing validation', or 'could be improved'. (3) Each entry must include: file path, line number, exact buggy code, what it should be, and severity P1/P2/P3 with reasoning. (4) If you are not certain, skip it."*

**Why this prompt was consequential:**
The constraint "(4) if you are not certain, skip it" is the most important part. Without it, AI produces 30 "potential issues" that waste your credibility in a live review when an interviewer asks you to justify each one. With it, AI produced 12 verifiable bugs — every one of which I confirmed by reading the source line myself.

**What this found:** B1 (visible in the `offset = (page-1)*page_size - 1` formula), B4 (missing `Depends(get_current_user)` in the function signature), F1 (literally `[page]` as the only dependency in `useEffect`), F10 (`null !== "admin"` always true because JWT never sets `role`).

**What AI missed that I found:** B8 — the `/auth/register` endpoint accepts `role: "admin"` from any unauthenticated caller. AI didn't flag this because there's no BUG comment on it, but reading the endpoint shows zero auth guard. Found by specifically reading every router endpoint for missing auth dependencies.

**What this demonstrates:** A Lead SDET's first job is accurate risk triage. Hallucinated bugs are worse than missing bugs — they erode the trust a report earns.

---

### 2. Playwright Framework — Designed to Outlive This App

**The actual prompt I used:**
> *"I'm building a Playwright TypeScript framework for a React + FastAPI app. The most important constraint: the infrastructure must be designed so the next engineer can point it at a completely different customer solution by only editing .env.test and writing new spec files. Show me: (a) exact folder structure with one-line description of each directory's purpose, (b) what lives in the fixtures layer vs page objects layer vs spec files, (c) how auth state is managed so login doesn't happen 50 times during a 400-test suite, (d) how test data is created so no test depends on seed data that may not exist."*

**Why this prompt was consequential:**
The assignment brief says "a framework that only works for this one app is not at bar." I front-loaded this constraint into the very first infrastructure prompt so every architectural decision was made with extensibility in mind. The result: three clean layers (infrastructure / adapters / specs), saved auth states per role, `Date.now()`-suffixed IDs everywhere, and a fixture injection pattern that composes without modification for any new service.

**What AI got wrong:** Initial design put auth state creation in `test.beforeAll`. This runs once per Playwright worker — with 2 workers, the JSON state files are written concurrently (race condition). Corrected to `globalSetup` in `playwright.config.ts` which runs exactly once before any worker. This is a known Playwright pitfall not prominently documented.

**Key decision I made:** `RESULTS_FILE` env variable in `playwright.config.ts` so UI and API runs write to `ui-results.json` and `api-results.json` separately — running API tests doesn't overwrite UI results. AI suggested a single `results.json`. I rejected this because it breaks the dashboard's ability to show both runs independently.

---

### 3. CI Pipeline — Meaningful Gates, Not Theater

**The actual prompt I used:**
> *"Design a GitHub Actions CI pipeline for a Playwright test suite with two layers: API tests (no browser) and E2E tests (Chromium). Requirements: (1) API tests run first — they're faster and should fail fast. (2) Coverage gate that fails the PR if pass rate drops below 80% — parse the Playwright JSON output to calculate this, not a code coverage tool. (3) Flake detection: re-run only failed tests with --last-failed, flag as flaky if they pass on retry. (4) Publish artifacts: HTML report, screenshots, videos, traces — these must be downloadable without digging. (5) Give me the definition of 'done' for a feature shipping on this system in one paragraph. Every gate should have a reason — no theater."*

**Why this prompt was consequential:**
The assignment rubric says "CI/CD quality gates (meaningful gates, not theater)" — this phrasing is a direct signal that reviewers have seen plenty of CI pipelines that look impressive but don't catch real regressions. The "no theater" constraint forced every gate to have an explicit reason:
- API-first: faster feedback, no browser overhead
- 80% pass rate: not 100% because `@bug` tests legitimately fail when bugs exist
- `--last-failed` flake detection: re-run is the standard pattern; if it passes on retry, it's flaky
- Artifact publishing: screenshots and traces are useless if you can't download them easily

**What I added that AI didn't suggest:** The coverage gate uses Playwright's `results.json` (already generated) rather than adding a separate coverage tool. This was the pragmatic choice — no extra tooling, no extra CI step, parses the file that already exists.

---

### 4. Test Layer Allocation — Which Bug Goes Where

**The actual prompt I used:**
> *"I have these bugs: [listed B1-B14, F1-F13 with brief descriptions]. For each bug, tell me: should the proof-of-concept test be at the API layer, E2E browser layer, or both? Criteria: API tests are faster and more deterministic. E2E tests are only justified when the bug can only manifest through browser interaction. Give me the allocation table and justify any non-obvious decisions."*

**Why this prompt was consequential:**
Pyramid balance is 20% of the rubric. Getting this wrong — putting everything in E2E — is the most common failure the assignment is designed to catch. AI's initial allocation was mostly correct but wrong on two critical cases:

**Override 1 — F1 (filter stale closure):** AI said "API test because the API filter parameter works correctly." Wrong. The bug is that React's `useEffect` never re-runs when filter state changes, so the API is never called with the new filter value. An API test passes because the API is fine. Only an E2E test that changes a UI filter and checks whether results update can catch this.

**Override 2 — F10 (delete button missing):** AI said "E2E only." I added API RBAC tests because the fix requires both backend (add `role` to JWT) and frontend (read `role` from JWT) changes. The API test catches incomplete fixes — e.g., if someone adds role to JWT but forgets to update the frontend check.

**Key principle:** A bug at the API layer has an API test. A bug at the interaction layer has an E2E test. A bug whose fix spans both layers needs tests at both layers.

---

### 5. API Evidence Report — Failure Evidence a Developer Can Read

**The actual prompt I used:**
> *"For failed API tests, I want to attach an HTML evidence report to each failure. The report must show: (a) each HTTP call with method badge (colour-coded GET/POST/PATCH/DELETE), URL, request body, response status as green tick or red cross, response body formatted as JSON, and timestamp. (b) A 'Why the test failed' section at the top showing the assertion error as Expected vs Received in plain English — NOT raw terminal output with ANSI escape codes. (c) A summary card: total calls, HTTP OK, HTTP error. The HTML must be self-contained and open directly in a browser. Generate the complete HTML template and the Playwright fixture code to attach it on test failure."*

**Why this prompt was consequential:**
Most test infrastructure fails at the evidence layer — failure messages that only the person who wrote the test can understand. This prompt was about making failures readable to the developer who needs to fix the bug, not just the tester who wrote the test.

**Critical technical issue AI missed:** When using `testInfo.attach('name', { body: html, contentType: 'text/html' })`, Playwright stores `path: null` in `results.json`. The dashboard reads `path` to serve the file — so the link was broken. Fixed by writing to `testInfo.outputPath('api-evidence.html')` first, then attaching with `{ path: filepath }`. Discovered by reading the actual `results.json` output — AI's code worked in principle but produced an inaccessible artifact.

**What AI got wrong in the template:** ANSI escape codes in assertion errors (`[22m[31mreceived[39m`) rendered as raw text in HTML. Fixed by adding `const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '').trim()`.

---

### 6. RBAC Coverage Matrix — Systematic, Not Random

**The actual prompt I used:**
> *"Generate a complete RBAC test matrix in table format: rows = roles (admin, editor, viewer, unauthenticated), columns = endpoints (GET /orders, GET /orders/:id, GET /orders/stats, POST /orders, PATCH /orders/:id, DELETE /orders/:id, POST /orders/upload-csv, POST /auth/login, POST /auth/register). Cells = expected HTTP status code. After the table, flag any cell where the expected behaviour is surprising or counter-intuitive — these are the highest-risk RBAC bugs."*

**Why this prompt was consequential:**
RBAC is the highest-risk category in any multi-role system. The matrix format forced systematic coverage — 4 roles × 9 endpoints = 36 combinations. Without the matrix, you test 20 and accidentally skip 16. The "flag surprising cells" instruction is the key insight: the matrix reveals that `GET /orders/stats` should require auth but doesn't (Bug B4) — visible only when you see the full row for "unauthenticated."

**What empirical testing caught that AI's matrix missed:** AI stated "unauthenticated requests return 401 for all endpoints." Running the actual tests showed FastAPI's `HTTPBearer` returns 403 for missing Authorization headers, not 401. This became Bug B12 — discovered only because I ran tests rather than trusting the theoretical matrix. AI is good at generating the plan; running the plan generates the truth.

---

### 7. Logging Gap-Fill — Where Logs Actually Help

**The actual prompt I used:**
> *"Review these FastAPI handlers: [pasted all router files]. The existing code uses structlog. Identify exactly which handlers are missing structured logs where adding them would materially help debug a production incident. Do not suggest adding logs everywhere — only where they answer 'what happened?' when something goes wrong. For each suggestion: state which event to log, at what level (INFO/WARNING/ERROR), what fields to include, and why this specific log point matters for debugging."*

**Why this prompt was consequential:**
The assignment rubric says "don't add a log statement to every line — add logs where they materially improve debuggability." This is a signal that reviewers have seen developers spray `print()` statements everywhere and call it "logging." The constraint "only where they answer 'what happened?'" forced AI to think about debugging scenarios, not just code coverage.

**What AI got right:** Identified `upload_csv` as the only handler with zero structlog calls — all other handlers had logging. Suggested three log points: upload started (with filename and user), row parse error (with row number and error), upload completed (with row counts).

**What I changed from AI's suggestion:** AI suggested WARNING level for row parse errors in a loop. I changed to WARNING (not ERROR) because skipped rows are expected behaviour for malformed CSVs — ERROR implies something unexpected happened at the system level. Also added `TypeError` to the except clause because `float(None)` on missing CSV columns was causing unhandled 500s (Bug B13) — found while implementing the logging.

---

### 8. Test Insights Dashboard — Architecture Decision

**The actual prompt I used:**
> *"I need a test insights dashboard that ingests Playwright JSON results and answers three questions a developer asks on Monday morning: (1) What's failing right now and is it new or chronic? (2) Am I trending better or worse over the last N runs? (3) For a failed E2E test, can I see the screenshot and error without leaving the dashboard? Technology constraints: single docker-compose up, vendor-neutral OSS only, no SaaS. Compare two options: (A) Grafana + InfluxDB, (B) Express + SQLite + vanilla Chart.js. Score each on: setup complexity, time to first working demo, maintainability by someone unfamiliar with the stack, and fit with the assignment rubric that says 'focused beats sprawling'."*

**Why this prompt was consequential:**
Structured as a trade-off analysis rather than "what should I use" — this produces a decision framework rather than a recommendation to blindly follow. The scoring exercise made the choice obvious: Grafana requires 3 containers, a DSL, and dashboard JSON config. For a 15-minute walkthrough demo, that's a liability.

**What this demonstrates:** AI is good at generating options. Experienced engineers structure prompts to force the trade-off analysis that leads to the right choice for the specific context.

---

### 9. Live Visual Bug Verification — Screenshots as Proof

**The actual prompt I used:**
> *"Write a Playwright script in plain JavaScript (no TypeScript compilation, no ts-node) that does the following for each of the three roles (admin, editor, viewer): logs in, navigates to every page, applies every filter combination (status filter × 4 values, customer name × 2 inputs, date range × 1 future date), and takes a full-page screenshot after each action. Save screenshots to test-results/screenshots/{role}/ with numbered filenames. Critical: capture screenshots BOTH before and after the post-login page refresh so I can visually compare the navbar state. The script must run with just `node script.js` from the tests/ directory."*

**Why this prompt was consequential:**
All bug analysis to this point was based on source code reading — logically correct but not empirically verified. Screenshots provided the first live confirmation and revealed bugs that code analysis cannot find:

- **Bug F13 (new — found only from screenshots):** Viewer role sees the Upload nav link. Code analysis shows the NavBar renders the same links for all roles, but you only notice the UX problem when you actually see "Dashboard | Orders | **Upload** | Sign out" for a viewer.
- **Bug F7 severity upgrade:** The Pending badge contrast issue looks mild in a hex color analysis. In the actual screenshot, the badge is nearly invisible — severity correctly upgraded from "minor" to "confirmed user-impacting."
- **Bug F1 confirmed:** Screenshots 07-14 show identical order lists regardless of which filter is selected — the same 20 rows appear whether Status = Pending, Completed, Failed, or whether a customer name is typed. Visual proof is more compelling than code analysis alone.

**What I overrode:** AI suggested committing screenshots as evidence in the repo. Rejected — screenshots are transient analysis artifacts, not durable evidence. The tests are the durable evidence. Committed screenshots bloat the repo and go stale the moment the data changes.

---

### 10. Test Strategy — Making Extensibility Concrete, Not Theoretical

**The actual prompt I used:**
> *"Write Section 5 of my test strategy document: how this framework extends to other customer solution types. The assignment brief specifically calls out: API-only services, LLM pipeline eval harnesses, and performance/concurrency suites. For each type: list the exact files that DO NOT change (copy-paste worthy), list the exact files that change and what specifically changes in each, and give a realistic time estimate for the first passing test on a new solution. Constraint: do not use the phrase 'add a new project' without specifying exactly what lines change in which file."*

**Why this prompt was consequential:**
The assignment says "A framework that only works for this one app is not at bar." The constraint "do not use the phrase 'add a new project' without specifying what lines change" forced AI out of hand-waving into specifics. This constraint comes from having read too many strategy documents that promise extensibility without proving it.

**What I added that AI didn't include:** Onboarding time estimates (§5e). AI gave architectural descriptions but no estimates. Time estimates are what you put in a proposal when a new customer engagement is being scoped — "30 minutes for a new REST API, 4 hours for a React SPA" is the kind of concrete commitment that separates a senior practitioner from someone describing possibilities.

**The key insight this produced:** Three components never change regardless of the target solution: the fixtures layer, the CI pipeline job structure, and the dashboard ingest API. These are stable because they depend on Playwright's test model (fixtures), GitHub Actions syntax (CI), and HTTP POST (dashboard). Everything else is a thin adapter over a standard pattern.

---

## Where AI Was Wrong or Misleading

### 1. `test.beforeAll` vs `globalSetup` for Auth State
AI suggested creating per-role auth storage states in `test.beforeAll`. This runs once per Playwright worker — with 2 workers, two processes attempt to write the same JSON files concurrently. Race condition. Correct approach: `globalSetup` in `playwright.config.ts`, which runs exactly once before any worker starts. This is a known Playwright pitfall that isn't prominently documented.

### 2. Bug F1 Layer Classification — "API Test Catches It"
When allocating Bug F1 (filter stale closure) to test layers, AI said "API layer — the filter parameter works." This is precisely wrong. The bug is that `useEffect` in React doesn't re-run when `filters` changes, so the API is never called with the new filter value. An API test passes because the API filter IS correct. Only a browser test that changes a filter in the UI and verifies whether the displayed results change can catch this.

### 3. RBAC Status Codes — Theoretical vs Actual
AI's RBAC matrix stated "unauthenticated requests return 401 for all endpoints." Running tests showed FastAPI's `HTTPBearer` returns 403 for missing headers. This became Bug B12 — discovered only because I ran tests rather than accepting AI's theoretical matrix. The lesson: run your tests.

### 4. Float Arithmetic Classified as P1
AI classified Bug B3 (float arithmetic for currency) as P1 blocking. Downgraded to P2 — Postgres `Numeric(12,4)` rounds the stored value, so individual records are correct. The real exposure is aggregate `SUM()` drift over millions of records. Real but not immediately blocking.

### 5. ANSI Codes in HTML Evidence Report
AI generated the evidence HTML report with assertion errors containing raw ANSI terminal escape codes (`[22m[31mreceived[39m`). These render as garbage text in a browser. Fixed by adding `stripAnsi()` before injecting error text into the HTML template.

---

## What I Deliberately Did Not Delegate to AI

**Bug severity classification:** B4 (unauthenticated stats endpoint) is P1 because it leaks business revenue data — total orders, status breakdown, total amount — to any unauthenticated caller. This is a judgment about business sensitivity, not a pattern AI can reliably detect.

**Manual bug verification:** Every bug in the report was confirmed by reading the specific source line before writing a test for it. AI cannot run code. A false-positive bug in a job application is a credibility failure.

**Test tag taxonomy:** `@smoke`, `@regression`, `@bug`, `@deliberately-failing`, `@admin` — these reflect a specific philosophy about what runs at each CI stage. Tags are a contract with the team, not a formatting choice.

**What to defer:** Unit tests (deferred — no standalone business logic not covered by API tests), cross-browser (deferred — internal tool, Chromium sufficient). These decisions required judgment about 15–20 hour budget allocation.

**The definition of done paragraph:** AI-generated definitions of done are generic. I wrote one tuned to this system's specific risk surface — mentioning the bug report update requirement and the 80% CI gate threshold.

---

## One Override: Dashboard Technology Stack

**AI's recommendation:** Grafana + InfluxDB + Telegraf with justification "industry standard for observability and test metrics."

**My decision:** Express + SQLite + Chart.js.

**Reasoning:**

The assignment rubric says: *"a working, focused dashboard beats an impressive incomplete one."* It also requires `docker-compose up` as the single start command.

Grafana adds: 3 containers (Grafana, InfluxDB, Telegraf), a Flux/InfluxQL query language the reviewer must learn to understand my queries, and Grafana dashboard JSON that I must commit and maintain. If any container fails during the 15-minute walkthrough, the demo fails.

Express + SQLite + Chart.js is: one Node.js process, one HTML file, zero query languages, zero external services. The whole dashboard is readable and debuggable in a single sitting.

The trade-offs I accepted: no built-in alerting, lower scalability ceiling. Both acceptable because this is a Monday-morning triage tool used by one team, not a production SLA monitoring system serving multiple teams 24/7. If this engagement extended to 6 months with 5 teams, I would revisit Grafana.

The decision trades long-term capability for immediate demonstrability and maintainability — which is exactly what the rubric rewarded.
