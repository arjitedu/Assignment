# Test Insights Dashboard

**Location:** `Assignment/dashboard/`  
A focused, vendor-neutral triage dashboard for the Order Processing test suite.
Built with Express + SQLite + Chart.js — no SaaS, no Grafana, one `docker-compose up`.

**Other deliverables:**
| What | Where |
|---|---|
| How to run everything | `Assignment/HOW_TO_RUN.md` |
| Bug report | `Assignment/docs/BUG_REPORT.md` |
| Test strategy | `Assignment/docs/TEST_STRATEGY.md` |
| Test specs | `Assignment/tests/specs/` |

## Quick Start

```bash
# Starts alongside the app automatically:
docker compose -f infra/docker-compose.yml up --build
# Dashboard: http://localhost:4000
```

Standalone:
```bash
cd dashboard && npm install
RESULTS_DIR=../test-results node server.js
```

## Ingest Results

After running the Playwright suite:
```bash
cd tests && npx playwright test
# Writes ../test-results/results.json

# Ingest via API:
curl -X POST http://localhost:4000/api/ingest \
  -H "Content-Type: application/json" \
  -d '{"path":"../test-results/results.json","runId":"run-001"}'
```

Or click **Ingest Results** in the UI.

## Monday Morning Triage (5-minute workflow)

1. Open `http://localhost:4000`
2. **Summary cards** — total / passed / failed / flaky counts at a glance
3. **Test Results tab** → filter to `failed` → expand error messages inline; click `[screenshot]` link
4. **Flaky Tests tab** — sorted by occurrence count; high-count flaky tests are masking real failures
5. **Chronic Failures tab** — failed in multiple runs = regression, not noise
6. **Trend Chart** — are failures or flakiness counts trending up over the last N runs?

## Architecture Decisions

| Decision | Rationale |
|---|---|
| Express + SQLite | Single process, no extra containers, `docker-compose up` just works |
| Chart.js (CDN) | Built into the HTML page, no build step |
| Flaky = pass-on-retry | A test recorded as `flaky` means it passed on the second attempt — real flake rate, not hidden in `passed` counts |
| Ingest API | CI can `curl /api/ingest` as a pipeline step — no human needed |
| Extension path | Swap SQLite → Postgres for multi-project support; schema is normalized |
