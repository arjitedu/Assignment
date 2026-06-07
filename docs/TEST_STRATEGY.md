# Test Strategy — Order Processing App
**Author:** Akshay Deore | **Date:** 2026-06-07  
**Location:** `Assignment/docs/TEST_STRATEGY.md`

**Related files:**
| What | Where |
|---|---|
| How to run tests | `Assignment/HOW_TO_RUN.md` |
| Bug report | `Assignment/docs/BUG_REPORT.md` |
| AI usage journal | `Assignment/docs/AI_DECISION_JOURNAL.md` |
| CI pipeline | `Assignment/.github/workflows/ci.yml` |
| All test specs | `Assignment/tests/specs/` |
| Dashboard | `Assignment/dashboard/` |

---

## 1. Scope and Objectives

The Order Processing system consists of three layers: a React frontend (SPA), a FastAPI backend, and a Postgres database. This strategy covers all three, with risk-proportionate test investment across the testing pyramid.

**Primary objective:** Establish a test infrastructure that is **not purpose-built for this app** but is extensible enough that the next engineer can point it at a completely different customer solution — API-only, LLM pipeline, or performance suite — without rewriting the harness. The Order Processing app is the test subject; the framework is the deliverable.

**What is in scope:**
- Authentication flows (all three roles: admin, editor, viewer)
- Order CRUD operations at both UI and API layers
- Role-based access control (RBAC) enforcement at every endpoint × every role
- CSV bulk-upload functionality
- Pagination and filtering behaviour
- All 29 bugs discovered during static and dynamic analysis

**What is explicitly out of scope:**
- Database migration testing (Alembic covers this; E2E would duplicate)
- Performance/load testing (addressed architecturally in §5)
- LLM evaluation harnesses (not applicable to this app; addressed architecturally in §5)
- Cross-browser compatibility (internal ops tool — Chromium sufficient)
- Accessibility audit beyond WCAG contrast bugs already filed

---

## 2. Risk-Based Test Prioritisation

Issues ranked by: **P1** = data-loss / security / blocking, **P2** = incorrect behaviour, **P3** = UX/performance

| ID | Layer | Confirmed | Severity | Description |
|----|-------|-----------|----------|-------------|
| B1 | API | ✅ LIVE | **P1** | Off-by-one pagination offset — first item skipped on pages ≥ 2 |
| B2 | API | ✅ LIVE | **P1** | No idempotency guard on CSV upload — duplicates visible in orders list |
| B4 | API | Code | **P1** | `/orders/stats` accessible without authentication |
| B8 | API | Code | **P1** | `/auth/register` unprotected — anyone can self-register as admin |
| F1 | UI  | ✅ LIVE | **P1** | All 4 filters broken — stale closure in `useOrders.ts` |
| F8 | UI  | ✅ LIVE | **P1** | NavBar not reactive after login — nav links only appear after page refresh |
| F10 | UI | ✅ LIVE | **P1** | Delete button hidden for all users including admin — JWT missing `role` |
| B3 | API | Code | **P2** | Float arithmetic for currency — precision drift in aggregate totals |
| F3 | UI  | ✅ LIVE | **P2** | `Math.floor` in Pagination — last page unreachable |
| B5 | API | Code | **P2** | Naive datetime filter — timezone mismatch causes wrong results |
| B6 | API | Code | **P2** | N+1 query in `list_orders` — O(n) DB round-trips |
| B15 | API | ✅ LIVE | **P1** | DELETE endpoint sets status to `failed` instead of deleting the record |
| F9 | UI  | Code | **P2** | `onRefresh` after delete is a no-op — deleted order stays in table |
| F4 | UI  | Code | **P3** | `setInterval` without `clearInterval` — memory leak |
| F6 | UI  | ✅ LIVE | **P3** | Timestamps displayed without timezone indication |
| F7 | UI  | ✅ LIVE | **P3** | WCAG contrast failure on status badges |

---

## 3. Test Pyramid (Actual Numbers)

```
           /\
          /UI \        221 tests — all pages × all roles × all filters × all states
         / E2E \       Screenshot+Video+Trace on every failure
        /--------\
       /   API    \    184 tests — all endpoints × all roles × boundary values
      /  Contracts \   API Evidence (HTML) on every failure
     /--------------\
    /  Unit (deferred)\  No pure business logic worthy of standalone unit tests today
   /------------------\
```

**Current suite size:** 415 total tests across 29 spec files

### Layer Rationale

**API tests (184, 44%):** All P1 backend bugs (B1, B2, B3, B4, B5) are backend-only and need no browser. API tests are faster (~30s vs ~8min for E2E), more stable, and give precise failure messages with full request/response evidence. They are the backbone.

**E2E tests (221, 53%):** Used only where the browser interaction chain matters — login→redirect, post-login refresh (F8), filter stale closure (F1), pagination rendering (F3), role-conditional UI elements. Page Object Model ensures locator changes are a one-file edit.

**Unit tests (deferred):** The backend has no standalone pure-function business logic not already covered by API tests. Unit tests would duplicate API test value at higher maintenance cost. Revisit if a business logic layer emerges.

---

## 4. Framework Architecture

```
tests/
├── playwright.config.ts      # Config-driven: BASE_URL, API_BASE_URL, RESULTS_FILE, retries
├── .env.test                 # Environment variables — only file to edit when onboarding
├── src/
│   ├── pages/                # Page Object Model — one class per UI page, zero assertions
│   │   ├── base.page.ts      # Shared nav, goto, reload — inherited by all pages
│   │   ├── login.page.ts
│   │   ├── dashboard.page.ts
│   │   ├── orders.page.ts
│   │   ├── order-detail.page.ts
│   │   └── upload.page.ts
│   ├── api/
│   │   └── api-client.ts     # Thin wrapper over Playwright APIRequestContext
│   │                         # Records every call → attaches HTML evidence on failure
│   ├── helpers/
│   │   ├── auth.helper.ts    # loginAs(role) — centralised post-login refresh
│   │   ├── test-data.helper.ts  # createOrder(), adminToken() — API-backed factories
│   │   └── global-setup.ts   # Creates playwright/.auth/{admin,editor,viewer}.json once
│   ├── data/
│   │   ├── users.ts          # USERS constant — all roles and credentials
│   │   └── orders.ts         # makeOrderPayload(), uniqueExternalId() — no hardcoded IDs
│   └── fixtures/
│       └── index.ts          # test.extend() — injects all page objects + tokens per test
└── specs/
    ├── setup/                # Auth state creation (runs once, reused by all tests)
    ├── e2e/                  # Browser tests: auth, dashboard, orders, upload
    └── api/                  # Browserless tests: auth, orders CRUD, RBAC, bug proofs
```

**Key design decisions:**

- **Fixture injection** — page objects and API client provided via `test.extend()`, keeping spec files clean of boilerplate. Adding a new page object is one class + one fixture line.
- **Auth state files** — one `playwright/.auth/{role}.json` per role, created once. Tests reuse saved state; login runs once per suite not per test.
- **Separate result files** — `ui-results.json` and `api-results.json` — running API tests doesn't overwrite UI results. Both persist in the dashboard dropdown.
- **Config-driven base URL** — `BASE_URL` and `API_BASE_URL` from `.env.test`. Change two lines to point at any new system.
- **Tag-based filtering** — `@smoke`, `@regression`, `@bug`, `@deliberately-failing`. CI runs `@smoke` on every commit, `@regression` on PRs.
- **Evidence on failure** — UI: screenshot + video + trace. API: HTML evidence report showing every request/response, assertion error, and explanation of why the test failed.

---

## 5. Extensibility — Onboarding a New Customer Solution

**The critical requirement:** The next engineer should be able to point this infrastructure at a completely different customer solution tomorrow without rewriting the harness.

Here is exactly what needs to change per solution type, and what stays the same:

---

### 5a. API-Only Solution (no frontend)

**What stays the same (zero changes):**
- `src/api/api-client.ts` — reuse as-is or extend for new endpoints
- `src/fixtures/index.ts` — fixture injection pattern
- `src/data/` — factory functions
- `src/helpers/test-data.helper.ts`
- `specs/api/` structure and tagging
- CI pipeline jobs (`api-tests`, `coverage-gate`, `flake-detection`)
- Dashboard (`dashboard/server.js`, `dashboard/public/index.html`)

**What changes (3 things):**
1. `.env.test` → update `API_BASE_URL` to new service URL
2. `src/api/api-client.ts` → add new endpoint methods (or replace if completely different API)
3. `specs/api/` → write new spec files for the new service

**Remove:**
- `projects.chromium` from `playwright.config.ts` (no browser needed)
- `src/pages/` directory (no UI to model)

**Evidence it works:** The `api` Playwright project already runs completely independently with `npx playwright test --project=api`. No browser installed, no frontend running.

---

### 5b. LLM Pipeline / Eval Harness

**What stays the same:**
- All of `src/fixtures/index.ts`, `src/helpers/`, `src/data/`
- API client pattern (LLM endpoints are HTTP too)
- CI pipeline structure
- Dashboard for triage

**What changes:**
1. `.env.test` → add `LLM_API_URL`, model name, eval dataset path
2. `playwright.config.ts` → add new project:
   ```typescript
   { name: 'llm', testMatch: /specs\/llm\/.*/, use: { baseURL: process.env.LLM_API_URL } }
   ```
3. `specs/llm/` → new directory with eval specs:
   - Call LLM endpoint with prompt
   - Assert structured output matches expected schema
   - Use `expect.toMatchSnapshot()` for golden-file baseline comparisons
   - Flag regressions when output quality degrades

**Dashboard shows:** LLM eval pass/fail per prompt alongside API and UI results.

---

### 5c. Performance / Concurrency Suite

**What stays the same:**
- CI pipeline (add one new job)
- Dashboard (ingest k6 JSON as a separate run)
- `.env.test` for target URLs

**What changes:**
1. Add `k6` as a dev dependency: `npm install -D k6`
2. `specs/perf/` → k6 scripts:
   ```javascript
   // specs/perf/orders-load.js
   export default function() { http.get(`${BASE_URL}/orders`) }
   export const options = { vus: 50, duration: '30s', thresholds: { 'http_req_p95': ['<500'] } }
   ```
3. `.github/workflows/ci.yml` → add `perf-gate` job that fails PR if p95 > threshold

**This is orthogonal to the Playwright suite** — k6 runs independently, its JSON output is ingested into the dashboard under a `perf-run-*` ID.

---

### 5d. What Never Changes Regardless of Solution

| Component | Why it's stable |
|---|---|
| `playwright.config.ts` project structure | Adding a project is one block — others untouched |
| `src/fixtures/index.ts` extension pattern | `test.extend()` composes indefinitely |
| Tag system (`@smoke`, `@regression`, `@bug`) | Universal — applies to any test type |
| CI pipeline job pattern | Add jobs without modifying existing ones |
| Dashboard ingest API (`POST /api/ingest`) | Accepts any Playwright JSON results file |
| `.env.test` as single onboarding touchpoint | One file to edit — credentials, URLs, config |

---

### 5e. Onboarding Time Estimate

| Solution type | Estimated time to first passing test |
|---|---|
| New REST API (same structure) | 30 minutes — edit `.env.test` + write spec |
| New REST API (different auth) | 2 hours — update `api-client.ts` auth + spec |
| React SPA (similar) | 4 hours — write page objects + spec |
| LLM pipeline | 4 hours — write eval spec + golden files |
| Performance suite | 2 hours — write k6 script + CI job |

---

## 6. Definition of Done

A feature is shippable on this system when:

> All existing `@smoke` and `@regression` tests pass with zero retries. Any new feature has API-layer contract tests covering the happy path and at least one negative case. If the feature adds a UI page, a corresponding Page Object class exists and is exercised by at least one E2E smoke test. Test coverage has not regressed (measured by the CI coverage gate at ≥80% pass rate). Screenshots, videos, and traces for any failure are published as CI artifacts. The bug report and strategy document are updated to reflect any new risk surface introduced by the feature.

---

## 7. CI Strategy

See `.github/workflows/ci.yml`. The pipeline runs on every PR:

```
PR opened
    ↓
start-services (Docker up, health check)
    ↓               ↓
api-tests        e2e-tests (with flake re-run on --last-failed)
    ↓               ↓
    └─── coverage-gate (≥80% pass rate required) ───┘
                    ↓
            publish-report (30-day artifact retention)
```

**Flake detection:** Failed tests are re-run once with `--last-failed`. If they pass on retry, flagged as flaky in the HTML report and dashboard Flaky Tests tab.

**Artifacts published on every run:** HTML report, JUnit XML, JSON (for dashboard), screenshots, videos, traces, API evidence HTML.
