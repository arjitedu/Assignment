# How to Run — Reviewer Guide

## 📹 Walkthrough Video

[15-minute async walkthrough](https://drive.google.com/file/d/1InKz_KY9ID9HXWAulh9XmKXFipfaL7a1/view?usp=sharing)

Covers: project structure, bug report (B1/B4/B15/F1/F10/F9), test strategy, CI pipeline, dashboard triage demo.

---

## Prerequisites

Before running anything, ensure these are installed on your machine:

| Requirement | Version | Check |
|---|---|---|
| **Docker** + Docker Compose | Latest | `docker --version` |
| **Node.js** | 18+ | `node --version` |
| **Git** | Any | `git --version` |

The repo must be cloned locally:
```bash
git clone <your-private-fork>
cd Assignment
```

That's it. The scripts handle everything else — npm install, Playwright browser download, Docker startup, test execution, and opening the dashboard.

---

## ⚡ One-Command Setup — Pick Your Script

Three dedicated scripts — each starts Docker, runs tests, ingests results into the dashboard, and opens the reports automatically. The application itself is never opened — only the dashboard and the test report.

---

### Run UI / E2E tests only

```bash
cd Assignment
chmod +x run-ui.sh && ./run-ui.sh
```

- Runs all Chromium E2E tests (all 3 roles: admin, editor, viewer)
- Run ID prefix: `ui-run-*`
- Opens: **Dashboard** (`http://localhost:4000`) + **Playwright Report** (`http://localhost:9323`)

---

### Run API tests only

```bash
chmod +x run-api.sh && ./run-api.sh
```

- Runs all API tests — no browser needed, fastest (~30s)
- Run ID prefix: `api-run-*`
- Opens: **Dashboard** (`http://localhost:4000`) + **Playwright Report** (`http://localhost:9324`)

> UI and API reports use **different ports** (9323 vs 9324) so both can be open side by side.

---

### Run everything (UI + API)

```bash
chmod +x run-all.sh && ./run-all.sh
```

Optional modes:
```bash
./run-all.sh --smoke     # @smoke tests only (~1 min)
./run-all.sh --bugs      # bug-proof tests only
./run-all.sh --failing   # deliberately failing (dashboard triage demo)
```

---

### URLs opened automatically (reports only — app is NOT opened)

| URL | What |
|---|---|
| http://localhost:4000 | **Test Insights Dashboard** |
| http://localhost:9323 | **Playwright Report** (UI run) |
| http://localhost:9324 | **Playwright Report** (API run) |

---

## Manual Steps (if you prefer step-by-step)

### Step 1 — Start Docker

```bash
cd Assignment
docker compose -f infra/docker-compose.yml up --build
```

| Service | URL |
|---|---|
| React frontend | http://localhost:3000 |
| FastAPI backend + Swagger | http://localhost:8000/docs |
| Postgres | localhost:5432 |
| **Test Dashboard** | **http://localhost:4000** |

---

### Step 2 — Install dependencies (one time)

```bash
cd Assignment/tests
npm install
npx playwright install --with-deps chromium
```

---

### Step 3 — Run tests

```bash
npm test                                           # all 395 tests
npm run test:api                                   # API only (no browser)
npm run test:e2e                                   # UI/E2E only
npm run test:smoke                                 # smoke gate
npm run test:bugs                                  # bug-proof tests
npx playwright test --grep "@deliberately-failing" # dashboard triage demo
```

---

### Step 4 — View HTML Report

```bash
npm run test:report
```

---

### Step 5 — Ingest results into Dashboard

```bash
curl -X POST http://localhost:4000/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"path":"/absolute/path/to/Assignment/test-results/results.json","runId":"run-1"}'
```

Or paste the path in the Dashboard UI at http://localhost:4000 and click **Ingest Results**.

### Dashboard tabs

| Tab | What it shows |
|---|---|
| **Test Results** | Every test — status, error message, screenshot link, filterable by status |
| **Trend Chart** | Pass/fail/flaky counts across the last N runs |
| **Flaky Tests** | Tests that passed on retry, sorted by occurrence |
| **Chronic Failures** | Tests that failed across multiple runs |

### Monday morning triage demo
1. `./run-all.sh --failing` — runs deliberately failing tests and opens the dashboard automatically
2. Dashboard → filter by `failed` → expand error message inline
3. Switch to **Chronic Failures** tab to distinguish regression vs. noise

---

## Credentials

| Email | Password | Role |
|---|---|---|
| admin@example.com | password123 | admin |
| editor@example.com | password123 | editor |
| viewer@example.com | password123 | viewer |

---

## What Gets Tested — 400+ Test Cases

| Layer | Files | Tests | Coverage |
|---|---|---|---|
| API | 7 spec files | ~150 | All endpoints × all roles × boundary values |
| UI/E2E | 21 spec files | ~245 | All pages × all roles × all filters × all states |
| **Total** | **28 files** | **~395** | |

**Key coverage areas:**
- Login flow — all 3 roles, invalid credentials, redirect guards, session handling
- Dashboard — stats cards vs API data, recent orders, all 3 roles
- Orders list — all 4 filters (status, customer, date range, combined), pagination, RBAC
- Order detail — all fields vs API, items table, status transitions, error states
- Upload — 1/3/10-row CSV, duplicates, role restrictions, amount verification
- Full RBAC matrix — every role × every endpoint × every HTTP method
- All 24 documented bugs — each has at least one proof test

## Documentation

All documents are in the **`docs/`** folder at the root of this repo (`Assignment/docs/`):

| File path | Contents |
|---|---|
| [`docs/BUG_REPORT.md`](docs/BUG_REPORT.md) | 29 bugs — severity, live confirmation, root cause, fix |
| [`docs/TEST_STRATEGY.md`](docs/TEST_STRATEGY.md) | Test pyramid, risk prioritisation, extensibility, definition of done |
| [`docs/AI_DECISION_JOURNAL.md`](docs/AI_DECISION_JOURNAL.md) | 10 consequential prompts, AI mistakes caught, overrides |
