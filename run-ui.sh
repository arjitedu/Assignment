#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
# run-ui.sh — Runs UI/E2E tests only, ingests into dashboard, opens reports
# ─────────────────────────────────────────────────────────────────────────────

set -e
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BLUE='\033[0;34m'; RED='\033[0;31m'; NC='\033[0m'
log()  { echo -e "${BLUE}▶ $1${NC}"; }
ok()   { echo -e "${GREEN}✓ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠ $1${NC}"; }
fail() { echo -e "${RED}✗ $1${NC}"; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TESTS_DIR="$SCRIPT_DIR/tests"
RESULTS_DIR="$SCRIPT_DIR/test-results"
REPORT_DIR="$SCRIPT_DIR/playwright-report"
REPORT_PORT=9323
RUN_ID="ui-run-$(date +%s)"
RESULTS_FILE="$RESULTS_DIR/ui-results.json"

open_url() {
  if command -v open &>/dev/null; then open "$1"; elif command -v xdg-open &>/dev/null; then xdg-open "$1"; else warn "Visit: $1"; fi
}

wait_for() {
  local name="$1" url="$2" timeout=120 elapsed=0
  log "Waiting for $name..."
  until curl -sf "$url" -o /dev/null; do
    sleep 3; elapsed=$((elapsed+3)); [ $elapsed -ge $timeout ] && fail "$name not ready"; echo -n "."; done
  echo ""; ok "$name is ready"
}

cleanup_stale_runs() {
  node -e "
const http = require('http');
const del = (id) => new Promise(res => { const r = http.request({host:'localhost',port:4000,path:'/api/runs/'+encodeURIComponent(id),method:'DELETE'},x=>{x.resume();x.on('end',res);}); r.end(); });
http.get('http://localhost:4000/api/runs', r => {
  let d=''; r.on('data',c=>d+=c); r.on('end', async()=>{
    const runs=JSON.parse(d); const stale=runs.filter(r=>r.total===0);
    for(const run of stale){ await del(run.run_id); console.log('Deleted stale:',run.run_id); }
    if(!stale.length) console.log('No stale runs.');
  });
});
" 2>/dev/null || warn "Could not clean stale runs (non-fatal)"
}

echo ""
echo "╔══════════════════════════════════════════════╗"
echo "║   UI / E2E Test Run — Chromium               ║"
echo "╚══════════════════════════════════════════════╝"
echo ""

# ── Step 1: Docker ───────────────────────────────────────────────────────────
log "Step 1/5 — Starting Docker + restarting dashboard..."
cd "$SCRIPT_DIR"
docker compose -f infra/docker-compose.yml up --build -d
docker compose -f infra/docker-compose.yml restart dashboard
ok "Docker started, dashboard restarted"

# ── Step 2: Wait ─────────────────────────────────────────────────────────────
log "Step 2/5 — Waiting for services..."
wait_for "Backend"   "http://localhost:8000/docs"
wait_for "Frontend"  "http://localhost:3000"
wait_for "Dashboard" "http://localhost:4000/api/summary"
cleanup_stale_runs
ok "All services ready"

# ── Step 3: Install deps ─────────────────────────────────────────────────────
log "Step 3/5 — Checking dependencies..."
cd "$TESTS_DIR"
[ ! -d "node_modules" ] && npm install && ok "npm install done" || ok "node_modules ready"
if [ ! -d "$HOME/.cache/ms-playwright" ] && [ ! -d "$HOME/Library/Caches/ms-playwright" ]; then
  npx playwright install --with-deps chromium && ok "Browser installed"
else ok "Browser already installed"; fi
mkdir -p "$TESTS_DIR/playwright/.auth" "$RESULTS_DIR"

# ── Step 4: Run UI tests ─────────────────────────────────────────────────────
log "Step 4/5 — Running UI / E2E tests (Chromium)..."
set +e
RESULTS_FILE="$RESULTS_FILE" npx playwright test --project=setup --project=chromium
TEST_EXIT=$?
set -e
[ $TEST_EXIT -eq 0 ] && ok "All UI tests passed!" || warn "Some UI tests failed (exit: $TEST_EXIT) — opening reports anyway"

# ── Step 5: Ingest + open reports ────────────────────────────────────────────
log "Step 5/5 — Ingesting results and opening reports..."

# Dashboard runs in Docker — it sees test-results via volume mount at /test-results/
CONTAINER_PATH="/test-results/ui-results.json"

if [ -f "$RESULTS_FILE" ]; then
  RESP=$(curl -s -X POST http://localhost:4000/api/ingest \
    -H "Content-Type: application/json" \
    -d "{\"path\":\"$CONTAINER_PATH\",\"runId\":\"$RUN_ID\"}")
  ok "UI results ingested → Run ID: $RUN_ID"
  echo "   $RESP"
else
  warn "ui-results.json not found at $RESULTS_FILE — skipping ingest"
fi

# Open Playwright HTML report
if [ -d "$REPORT_DIR" ]; then
  pkill -f "playwright show-report" 2>/dev/null || true
  cd "$TESTS_DIR"
  npx playwright show-report "$REPORT_DIR" --host localhost --port $REPORT_PORT &
  sleep 2
  open_url "http://localhost:$REPORT_PORT"
  ok "Playwright report → http://localhost:$REPORT_PORT"
fi

# Open dashboard (shows latest run automatically)
open_url "http://localhost:4000"
ok "Dashboard → http://localhost:4000"

echo ""
echo "╔═══════════════════════════════════════════════════════╗"
echo "║  UI Test Run Complete                                 ║"
echo "║  Dashboard → http://localhost:4000                    ║"
echo "║  Report    → http://localhost:$REPORT_PORT                    ║"
echo "║  Run ID:   $RUN_ID"
echo "╚═══════════════════════════════════════════════════════╝"
echo ""

exit $TEST_EXIT
