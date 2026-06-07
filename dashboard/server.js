/**
 * Test Insights Dashboard — Express + SQLite server
 *
 * Ingests Playwright JSON results (test-results/results.json) and provides
 * a web UI for Monday-morning triage: pass rates, flaky tests, failure details.
 *
 * Start: node server.js
 * Port:  4000 (configurable via PORT env var)
 */

const express = require('express');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 4000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'dashboard.db');
const RESULTS_DIR = process.env.RESULTS_DIR || path.join(__dirname, '../test-results');

// ── Database setup ────────────────────────────────────────────────────────────

const db = new Database(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS runs (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id       TEXT NOT NULL UNIQUE,
    ingested_at  TEXT NOT NULL DEFAULT (datetime('now')),
    total        INTEGER DEFAULT 0,
    passed       INTEGER DEFAULT 0,
    failed       INTEGER DEFAULT 0,
    flaky        INTEGER DEFAULT 0,
    skipped      INTEGER DEFAULT 0,
    duration_ms  INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS test_results (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id       TEXT NOT NULL,
    suite        TEXT,
    title        TEXT NOT NULL,
    status       TEXT NOT NULL,
    duration_ms  INTEGER DEFAULT 0,
    error_message TEXT,
    screenshot   TEXT,
    video        TEXT,
    trace        TEXT,
    retry_count  INTEGER DEFAULT 0,
    FOREIGN KEY (run_id) REFERENCES runs(run_id)
  );

  CREATE INDEX IF NOT EXISTS idx_results_run   ON test_results(run_id);
  CREATE INDEX IF NOT EXISTS idx_results_title ON test_results(title);
  CREATE INDEX IF NOT EXISTS idx_results_status ON test_results(status);
`);

// ── Ingest Playwright JSON results ────────────────────────────────────────────

function ingestResults(jsonPath, runId) {
  if (!fs.existsSync(jsonPath)) {
    console.warn(`Results file not found: ${jsonPath}`);
    return { error: 'File not found' };
  }

  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
  const timestamp = new Date().toISOString();

  // Check if already ingested
  const existing = db.prepare('SELECT id FROM runs WHERE run_id = ?').get(runId);
  if (existing) {
    console.log(`Run ${runId} already ingested, skipping`);
    return { skipped: true };
  }

  let total = 0, passed = 0, failed = 0, flaky = 0, skipped = 0;
  const testRows = [];

  /**
   * Playwright JSON structure (confirmed from actual output):
   *
   *   raw.suites[]          — one entry per spec file
   *     .specs[]            — direct test cases (no describe block)
   *       .tests[]          — one entry per Playwright project (chromium, api, setup…)
   *         .results[]      — one entry per attempt/retry
   *     .suites[]           — nested describe() blocks
   *       .specs[]          — test cases inside describe
   *         .tests[]
   *           .results[]
   *
   * The bug in the original parser: it read `spec.results` directly,
   * but results live at `spec.tests[n].results` — one level deeper.
   */
  function processSpecs(specs, suitePath) {
    for (const spec of specs || []) {
      // Each spec has tests[] — one per Playwright project that ran it
      for (const test of spec.tests || []) {
        const results = test.results || [];
        const attempts = results.length;

        let finalStatus = 'skipped';
        let errorMsg = null;
        let durationMs = 0;
        let screenshotPath = null;
        let videoPath = null;
        let tracePath = null;

        if (attempts > 0) {
          if (test.status === 'flaky')         finalStatus = 'flaky';
          else if (test.status === 'skipped')  finalStatus = 'skipped';
          else if (test.status === 'expected') finalStatus = 'passed';
          else {
            const lastResult = results[results.length - 1];
            if (lastResult.status === 'passed') finalStatus = attempts > 1 ? 'flaky' : 'passed';
            else if (['failed','timedOut'].includes(lastResult.status)) finalStatus = 'failed';
            else finalStatus = lastResult.status || 'skipped';
          }

          durationMs = results.reduce((sum, r) => sum + (r.duration || 0), 0);

          const lastResult = results[results.length - 1];
          if (finalStatus === 'failed') {
            errorMsg = lastResult.error?.message?.slice(0, 1000)
              || lastResult.errors?.[0]?.message?.slice(0, 1000)
              || null;
          }

          // Parse all attachments — screenshot, video, trace separately
          for (const r of results) {
            for (const att of r.attachments || []) {
              const attPath = att.path || att.name || null;
              // Screenshot
              if ((att.contentType === 'image/png' || att.name === 'screenshot') && !screenshotPath) {
                screenshotPath = attPath;
              }
              // Video (.webm)
              if ((att.contentType === 'video/webm' || att.name === 'video' || (attPath && attPath.endsWith('.webm'))) && !videoPath) {
                videoPath = attPath;
              }
              // Trace (.zip)
              if ((att.name === 'trace' || (attPath && attPath.endsWith('.zip'))) && !tracePath) {
                tracePath = attPath;
              }
              // API evidence
              // API evidence: prefer HTML (renders in browser), fallback to JSON
              if (att.name === 'api-evidence.html' && !tracePath) {
                tracePath = attPath;
              }
              if ((att.name === 'api-evidence.json' || att.name === 'api-call-summary.txt') && !tracePath) {
                tracePath = attPath;
              }
            }
          }
        }

        total++;
        if (finalStatus === 'passed')       passed++;
        else if (finalStatus === 'failed')  failed++;
        else if (finalStatus === 'flaky')   flaky++;
        else skipped++;

        testRows.push({
          run_id:        runId,
          suite:         suitePath,
          title:         `${spec.title} [${test.projectName || ''}]`,
          status:        finalStatus,
          duration_ms:   durationMs,
          error_message: errorMsg,
          screenshot:    screenshotPath,
          video:         videoPath,
          trace:         tracePath,
          retry_count:   Math.max(0, attempts - 1),
        });
      }
    }
  }

  function processSuites(suites, suitePath = '') {
    for (const suite of suites || []) {
      const currentPath = suitePath ? `${suitePath} > ${suite.title}` : suite.title;

      // Process specs directly on this suite (tests outside describe blocks)
      processSpecs(suite.specs, currentPath);

      // Recurse into nested describe() blocks
      processSuites(suite.suites, currentPath);
    }
  }

  processSuites(raw.suites || []);

  // Insert run summary
  db.prepare(`
    INSERT INTO runs (run_id, ingested_at, total, passed, failed, flaky, skipped, duration_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(runId, timestamp, total, passed, failed, flaky, skipped, 0);

  // Bulk insert test results
  const insertTest = db.prepare(`
    INSERT INTO test_results (run_id, suite, title, status, duration_ms, error_message, screenshot, video, trace, retry_count)
    VALUES (@run_id, @suite, @title, @status, @duration_ms, @error_message, @screenshot, @video, @trace, @retry_count)
  `);
  const insertMany = db.transaction((rows) => rows.forEach(r => insertTest.run(r)));
  insertMany(testRows);

  console.log(`Ingested run ${runId}: ${passed}P ${failed}F ${flaky}K ${skipped}S / ${total}`);
  return { runId, total, passed, failed, flaky, skipped };
}

// NOTE: Auto-ingest on startup is DISABLED.
// Results are ingested explicitly by run-ui.sh / run-api.sh / run-all.sh.
// Auto-ingest caused the dashboard to show stale data from the previous run
// every time the container restarted, overriding the fresh run ingestion.
console.log('Dashboard ready. Waiting for explicit ingest via POST /api/ingest ...');

// ── API routes ────────────────────────────────────────────────────────────────

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Serve test artifacts (screenshots, videos, traces, api-evidence.json)
// so dashboard links like [screenshot] and [evidence] open directly in browser.
const artifactsDir = path.join(RESULTS_DIR, 'artifacts');
app.use('/artifacts', express.static(artifactsDir, { dotfiles: 'allow' }));

// List all runs (for trend chart)
app.get('/api/runs', (req, res) => {
  const runs = db.prepare('SELECT * FROM runs ORDER BY ingested_at DESC LIMIT 50').all();
  res.json(runs);
});

// Get tests for a specific run
app.get('/api/runs/:runId/tests', (req, res) => {
  const { runId } = req.params;
  const { status } = req.query;
  let query = 'SELECT * FROM test_results WHERE run_id = ?';
  const params = [runId];
  if (status) {
    query += ' AND status = ?';
    params.push(status);
  }
  query += ' ORDER BY status DESC, duration_ms DESC';
  res.json(db.prepare(query).all(...params));
});

// Flaky tests across all runs
app.get('/api/flaky', (req, res) => {
  const flaky = db.prepare(`
    SELECT title, suite, COUNT(*) as occurrence_count,
           MAX(run_id) as last_run_id
    FROM test_results
    WHERE status = 'flaky'
    GROUP BY title, suite
    ORDER BY occurrence_count DESC
    LIMIT 20
  `).all();
  res.json(flaky);
});

// Chronically failing tests (failed in last N runs)
app.get('/api/chronic-failures', (req, res) => {
  const chronic = db.prepare(`
    SELECT title, suite, COUNT(*) as fail_count
    FROM test_results
    WHERE status = 'failed'
    GROUP BY title, suite
    HAVING fail_count >= 2
    ORDER BY fail_count DESC
    LIMIT 20
  `).all();
  res.json(chronic);
});

// Ingest new results file via API
app.post('/api/ingest', (req, res) => {
  const { path: resultsPath, runId, force } = req.body;
  const rid = runId || `run-${Date.now()}`;
  const rpath = resultsPath || defaultResultsPath;

  // If force=true, delete the existing run first so it gets re-parsed
  if (force) {
    db.prepare('DELETE FROM test_results WHERE run_id = ?').run(rid);
    db.prepare('DELETE FROM runs WHERE run_id = ?').run(rid);
    console.log(`Force re-ingest: deleted existing run ${rid}`);
  }

  const result = ingestResults(rpath, rid);
  res.json(result);
});

// Delete a specific run (so it can be re-ingested with fixed parser)
app.delete('/api/runs/:runId', (req, res) => {
  const { runId } = req.params;
  db.prepare('DELETE FROM test_results WHERE run_id = ?').run(runId);
  db.prepare('DELETE FROM runs WHERE run_id = ?').run(runId);
  res.json({ deleted: runId });
});

// Summary stats for the latest run
app.get('/api/summary', (req, res) => {
  const latest = db.prepare('SELECT * FROM runs ORDER BY ingested_at DESC LIMIT 1').get();
  if (!latest) return res.json({ message: 'No runs ingested yet' });
  res.json(latest);
});

app.listen(PORT, () => {
  console.log(`Test Insights Dashboard running at http://localhost:${PORT}`);
});
