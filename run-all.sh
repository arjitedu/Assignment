#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
# run-all.sh — Runs ALL tests (UI + API), ingests both into dashboard
#
# Options:
#   ./run-all.sh            Run everything
#   ./run-all.sh --smoke    Run only @smoke tests
#   ./run-all.sh --bugs     Run only bug-proof tests
#   ./run-all.sh --failing  Run deliberately failing tests (dashboard demo)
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
TS=$(date +%s)
UI_RUN_ID="ui-run-$TS"
API_RUN_ID="api-run-$TS"
UI_RESULTS_FILE="$RESULTS_DIR/ui-results.json"
API_RESULTS_FILE="$RESULTS_DIR/api-results.json"

# Parse flags
UI_CMD="npx playwright test --project=setup --project=chromium"
API_CMD="npx playwright test --project=api"
RUN_LABEL="full"
for arg in "$@"; do
  case $arg in
    --smoke)   UI_CMD="$UI_CMD --grep @smoke"; API_CMD="$API_CMD --grep @smoke"; RUN_LABEL="smoke" ;;
    --bugs)    UI_CMD="$UI_CMD --grep @bug";   API_CMD="$API_CMD --grep @bug";   RUN_LABEL="bugs"  ;;
    --failing) UI_CMD="npx playwright test --project=setup --project=chromium --grep @deliberately-failing"; API_CMD="echo skipping-api"; RUN_LABEL="failing" ;;
  esac
done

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

ingest() {
  local host_file="$1" run_id="$2" label="$3" container_path="$4"
  # host_file = path on this machine (for existence check)
  # container_path = path inside Docker (what the dashboard server reads)
  if [ -f "$host_file" ]; then
    RESP=$(curl -s -X POST http://localhost:4000/api/ingest \
      -H "Content-Type: application/json" \
      -d "{\"path\":\"$container_path\",\"runId\":\"$run_id\"}")
    ok "$label ingested → $run_id"
    echo "   $RESP"
  else
    warn "$label results file not found: $host_file"
  fi
}

echo ""
echo "╔══════════════════════════════════════════════════╗"
echo "║   Order Processing — Full Test Run ($RUN_LABEL)  ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

# ── Step 1: Docker ───────────────────────────────────────────────────────────
log "Step 1/6 — Starting Docker + restarting dashboard..."
cd "$SCRIPT_DIR"
docker compose -f infra/docker-compose.yml up --build -d
docker compose -f infra/docker-compose.yml restart dashboard
ok "Docker started, dashboard restarted"

# ── Step 2: Wait ─────────────────────────────────────────────────────────────
log "Step 2/6 — Waiting for all services..."
wait_for "Backend"   "http://localhost:8000/docs"
wait_for "Frontend"  "http://localhost:3000"
wait_for "Dashboard" "http://localhost:4000/api/summary"
cleanup_stale_runs

# ── Step 3: Install deps ─────────────────────────────────────────────────────
log "Step 3/6 — Checking dependencies..."
cd "$TESTS_DIR"
[ ! -d "node_modules" ] && npm install && ok "npm install done" || ok "node_modules ready"
if [ ! -d "$HOME/.cache/ms-playwright" ] && [ ! -d "$HOME/Library/Caches/ms-playwright" ]; then
  npx playwright install --with-deps chromium && ok "Browser installed"
else ok "Browser already installed"; fi
mkdir -p "$TESTS_DIR/playwright/.auth" "$RESULTS_DIR"

# ── Step 4: Run API tests (fast, no browser) ─────────────────────────────────
log "Step 4/6 — Running API tests..."
set +e
RESULTS_FILE="$API_RESULTS_FILE" eval $API_CMD
API_EXIT=$?
set -e
[ $API_EXIT -eq 0 ] && ok "All API tests passed!" || warn "Some API tests failed (exit: $API_EXIT)"

# ── Step 5: Run UI/E2E tests ─────────────────────────────────────────────────
log "Step 5/6 — Running UI / E2E tests (Chromium)..."
set +e
RESULTS_FILE="$UI_RESULTS_FILE" eval $UI_CMD
UI_EXIT=$?
set -e
[ $UI_EXIT -eq 0 ] && ok "All UI tests passed!" || warn "Some UI tests failed (exit: $UI_EXIT)"

# ── Step 6: Ingest both + open reports ───────────────────────────────────────
log "Step 6/6 — Ingesting results and opening reports..."
ingest "$API_RESULTS_FILE" "$API_RUN_ID" "API results" "/test-results/api-results.json"
ingest "$UI_RESULTS_FILE"  "$UI_RUN_ID"  "UI results"  "/test-results/ui-results.json"

# Open Playwright HTML report
if [ -d "$REPORT_DIR" ]; then
  pkill -f "playwright show-report" 2>/dev/null || true
  cd "$TESTS_DIR"
  npx playwright show-report "$REPORT_DIR" --host localhost --port $REPORT_PORT &
  sleep 2
  open_url "http://localhost:$REPORT_PORT"
  ok "Playwright report → http://localhost:$REPORT_PORT"
fi

# Open dashboard — show the most recent UI run
open_url "http://localhost:4000"
ok "Dashboard → http://localhost:4000"

# ── Summary ───────────────────────────────────────────────────────────────────
echo ""
echo "╔═══════════════════════════════════════════════════════╗"
echo "║  All done!                                            ║"
echo "║  Dashboard    → http://localhost:4000                 ║"
echo "║  Test Report  → http://localhost:$REPORT_PORT                 ║"
echo "║  UI Run ID:   $UI_RUN_ID"
echo "║  API Run ID:  $API_RUN_ID"
echo "╚═══════════════════════════════════════════════════════╝"
echo ""

# Return worst exit code
[ $API_EXIT -ne 0 ] && exit $API_EXIT || exit $UI_EXIT
