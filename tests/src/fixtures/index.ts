import { test as base, expect } from '@playwright/test';
import { LoginPage } from '../pages/login.page';
import { DashboardPage } from '../pages/dashboard.page';
import { OrdersPage } from '../pages/orders.page';
import { OrderDetailPage } from '../pages/order-detail.page';
import { UploadPage } from '../pages/upload.page';
import { ApiClient, getAuthToken } from '../api/api-client';
import { TestDataHelper } from '../helpers/test-data.helper';
import { USERS, type UserRole } from '../data/users';

// ── Page fixture types ────────────────────────────────────────────────────────

type PageFixtures = {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  ordersPage: OrdersPage;
  orderDetailPage: OrderDetailPage;
  uploadPage: UploadPage;
};

// ── API/helper fixture types ──────────────────────────────────────────────────

type HelperFixtures = {
  apiClient: ApiClient;
  testData: TestDataHelper;
  adminToken: string;
  editorToken: string;
  viewerToken: string;
  tokenFor: (role: UserRole) => Promise<string>;
};

type AllFixtures = PageFixtures & HelperFixtures;

/**
 * Extended test object with all page objects and helpers pre-wired.
 * Import `test` and `expect` from this file instead of @playwright/test.
 *
 * Evidence strategy:
 *   UI failures  → screenshot + video + trace (playwright.config: retain-on-failure)
 *                  stored in: test-results/artifacts/{test-name}/
 *   API failures → full request/response log attached as api-evidence.json
 *                  stored in: test-results/artifacts/{test-name}/api-evidence.json
 *                  visible in Playwright HTML report + dashboard [evidence] link
 */
export const test = base.extend<AllFixtures>({
  // ── Page objects ────────────────────────────────────────────────────────────

  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },

  dashboardPage: async ({ page }, use) => {
    await use(new DashboardPage(page));
  },

  ordersPage: async ({ page }, use) => {
    await use(new OrdersPage(page));
  },

  orderDetailPage: async ({ page }, use) => {
    await use(new OrderDetailPage(page));
  },

  uploadPage: async ({ page }, use) => {
    await use(new UploadPage(page));
  },

  // ── API client — attaches full call log on failure as HTML report ─────────────

  apiClient: async ({ request }, use, testInfo) => {
    const client = new ApiClient(request);
    await use(client);

    // After the test: if it failed, attach API evidence as readable HTML
    if (testInfo.status !== 'passed' && testInfo.status !== 'skipped') {
      if (client.callLog.length > 0) {

        // Build HTML evidence report — readable by devs and testers
        const rows = client.callLog.map((c, i) => {
          const statusColor = c.ok ? '#16a34a' : '#dc2626';
          const statusBg   = c.ok ? '#dcfce7' : '#fee2e2';
          const reqBody = c.requestBody
            ? JSON.stringify(c.requestBody, null, 2)
            : 'none';
          const resBody = typeof c.responseBody === 'object'
            ? JSON.stringify(c.responseBody, null, 2)
            : String(c.responseBody ?? '');

          return `
            <div class="call">
              <div class="call-header">
                <span class="num">#${i + 1}</span>
                <span class="method ${c.method}">${c.method}</span>
                <span class="url">${c.url}</span>
                <span class="${c.ok ? 'status-ok' : 'status-fail'}">
                  ${c.responseStatus} ${c.ok ? '✓ HTTP OK' : '✗ HTTP ERROR'}
                </span>
                <span class="ts">${c.timestamp}</span>
              </div>
              <div class="call-body">
                <div class="section">
                  <div class="label">📤 Request Body</div>
                  <pre>${reqBody.length > 1000 ? reqBody.slice(0, 1000) + '\n... (truncated)' : reqBody}</pre>
                </div>
                <div class="section">
                  <div class="label">📥 Response Body</div>
                  <pre>${resBody.length > 2000 ? resBody.slice(0, 2000) + '\n... (truncated)' : resBody}</pre>
                </div>
              </div>
            </div>`;
        }).join('');

        // Get the test assertion error — strip ANSI terminal color codes
        const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '').trim();

        const testErrors = testInfo.errors || [];
        const rawError = testErrors.length > 0
          ? testErrors.map((e: { message?: string }) => e.message || '').join('\n')
          : '';
        const assertionError = rawError ? stripAnsi(rawError).slice(0, 600) : null;

        // NOTE: API calls can all return 200 OK while the TEST still fails.
        // This happens when the API responds successfully but returns WRONG DATA.
        // Example: Bug B1 — page 1 and page 2 return the same item (200 OK but wrong content).
        // The "API calls passed" means no HTTP errors. Test failure is from the assertion.
        const apiCallsFailed = client.callLog.filter(c => !c.ok).length;
        const overallStatus = '#dc2626'; // always red in evidence since test failed

        const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<title>API Evidence — ${testInfo.title}</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:24px}
  h1{font-size:1.1rem;color:#fff;margin-bottom:4px}
  .meta{font-size:.8rem;color:#64748b;margin-bottom:16px}
  .status-badge{display:inline-block;padding:3px 10px;border-radius:999px;font-size:.75rem;font-weight:700;background:#dc262622;color:#f87171;border:1px solid #dc262644;margin-left:8px}
  .assertion-error{background:#1a0a0a;border:2px solid #dc2626;border-radius:10px;padding:16px;margin-bottom:20px}
  .assertion-title{color:#f87171;font-size:.8rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;margin-bottom:12px}
  .assertion-human{font-size:.8rem}
  .note{background:#1e293b;border:1px solid #334155;border-radius:8px;padding:12px;margin-bottom:20px;font-size:.78rem;color:#94a3b8;line-height:1.6}
  .note strong{color:#e2e8f0}
  .call{background:#1e293b;border:1px solid #1e3a5f;border-radius:10px;margin-bottom:16px;overflow:hidden}
  .call-header{display:flex;align-items:center;gap:10px;padding:12px 16px;background:#162032;flex-wrap:wrap}
  .num{color:#64748b;font-size:.75rem;min-width:24px}
  .method{padding:2px 8px;border-radius:4px;font-size:.72rem;font-weight:700;letter-spacing:.05em}
  .GET{background:#1d4ed822;color:#60a5fa;border:1px solid #1d4ed844}
  .POST{background:#16a34a22;color:#4ade80;border:1px solid #16a34a44}
  .PATCH{background:#d9770622;color:#fb923c;border:1px solid #d9770644}
  .DELETE{background:#dc262622;color:#f87171;border:1px solid #dc262644}
  .url{flex:1;font-family:monospace;font-size:.8rem;color:#94a3b8;word-break:break-all}
  .status-ok{padding:3px 10px;border-radius:999px;font-size:.72rem;font-weight:700;background:#16a34a22;color:#4ade80;border:1px solid #16a34a44}
  .status-fail{padding:3px 10px;border-radius:999px;font-size:.72rem;font-weight:700;background:#dc262622;color:#f87171;border:1px solid #dc262644}
  .ts{font-size:.7rem;color:#475569;white-space:nowrap}
  .call-body{padding:16px}
  .section{margin-bottom:12px}
  .label{font-size:.7rem;text-transform:uppercase;letter-spacing:.08em;color:#64748b;margin-bottom:6px;font-weight:600}
  pre{background:#0f172a;border:1px solid #1e3a5f;border-radius:6px;padding:12px;font-size:.75rem;overflow-x:auto;margin:0;color:#cbd5e1;white-space:pre-wrap;word-break:break-all;max-height:300px;overflow-y:auto}
  .summary{background:#1e293b;border:1px solid #1e3a5f;border-radius:10px;padding:16px;margin-bottom:20px;display:flex;gap:24px;flex-wrap:wrap}
  .summary-item{text-align:center;min-width:80px}
  .summary-val{font-size:1.5rem;font-weight:700}
  .summary-label{font-size:.7rem;color:#64748b;text-transform:uppercase}
</style></head><body>
<h1>🔍 API Evidence Report <span class="status-badge">TEST FAILED</span></h1>
<div class="meta">Test: <strong>${testInfo.title}</strong> &nbsp;|&nbsp; Captured: ${new Date().toISOString()}</div>

${assertionError ? `
<div class="assertion-error">
  <div class="assertion-title">❌ Why the Test Failed</div>
  <div class="assertion-human">
    ${(() => {
      // Parse assertion error into human-readable lines
      const lines = assertionError.split('\n').filter((l: string) => l.trim());
      const expected = lines.find((l: string) => l.includes('Expected'));
      const received = lines.find((l: string) => l.includes('Received'));
      const errorType = lines[0] || '';

      if (expected && received) {
        return `
          <div style="margin-bottom:8px;color:#fca5a5;font-size:.8rem">${errorType.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
          <div style="display:flex;gap:16px;flex-wrap:wrap">
            <div style="flex:1;min-width:200px;background:#0f172a;border:1px solid #16a34a44;border-radius:6px;padding:10px">
              <div style="font-size:.7rem;color:#4ade80;font-weight:700;margin-bottom:4px">✅ EXPECTED (correct behaviour)</div>
              <div style="font-family:monospace;font-size:.78rem;color:#e2e8f0">${expected.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
            </div>
            <div style="flex:1;min-width:200px;background:#0f172a;border:1px solid #dc262644;border-radius:6px;padding:10px">
              <div style="font-size:.7rem;color:#f87171;font-weight:700;margin-bottom:4px">❌ RECEIVED (actual behaviour = bug)</div>
              <div style="font-family:monospace;font-size:.78rem;color:#e2e8f0">${received.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
            </div>
          </div>`;
      }
      return `<div style="font-family:monospace;font-size:.78rem;color:#fca5a5;white-space:pre-wrap">${assertionError.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>`;
    })()}
  </div>
</div>` : ''}

<div class="note">
  <strong>ℹ️ How to read this report:</strong><br>
  • <strong>API Calls (HTTP OK/Error)</strong> = did the server respond? 200 = yes, 4xx/5xx = server error.<br>
  • <strong>Test Assertion Failure</strong> = did the response contain the RIGHT data? A test can fail even when all API calls return 200 OK — the server responded but the data was wrong (wrong value, wrong count, wrong order, missing field, etc.).<br>
  • The <strong>"Why the Test Failed"</strong> box above shows the exact mismatch between what was expected and what the API actually returned. This works for any test failure — wrong status code, wrong data, wrong count, wrong ID, etc.
</div>

<div class="summary">
  <div class="summary-item"><div class="summary-val" style="color:#60a5fa">${client.callLog.length}</div><div class="summary-label">API Calls</div></div>
  <div class="summary-item"><div class="summary-val" style="color:#4ade80">${client.callLog.filter(c => c.ok).length}</div><div class="summary-label">HTTP OK</div></div>
  <div class="summary-item"><div class="summary-val" style="color:${apiCallsFailed > 0 ? '#f87171' : '#94a3b8'}">${apiCallsFailed}</div><div class="summary-label">HTTP Error</div></div>
</div>
${rows}
</body></html>`;

        // Write evidence to FILE first (not body) so Playwright records the
        // path in results.json — body-only attachments get path=null which
        // breaks the dashboard artifact link.
        const fs = await import('fs');

        const htmlPath = testInfo.outputPath('api-evidence.html');
        fs.writeFileSync(htmlPath, html, 'utf-8');
        await testInfo.attach('api-evidence.html', {
          path: htmlPath,
          contentType: 'text/html',
        });

        const jsonData = JSON.stringify({
          test: testInfo.title,
          status: testInfo.status,
          capturedAt: new Date().toISOString(),
          totalCalls: client.callLog.length,
          failedCalls: client.callLog.filter(c => !c.ok).length,
          apiCalls: client.callLog,
        }, null, 2);
        const jsonPath = testInfo.outputPath('api-evidence.json');
        fs.writeFileSync(jsonPath, jsonData, 'utf-8');
        await testInfo.attach('api-evidence.json', {
          path: jsonPath,
          contentType: 'application/json',
        });
      }
    }
  },

  // ── Test data helper ────────────────────────────────────────────────────────

  testData: async ({ request }, use) => {
    await use(new TestDataHelper(request));
  },

  // ── Auth tokens ─────────────────────────────────────────────────────────────

  adminToken: async ({ request }, use) => {
    const token = await getAuthToken(request, USERS.admin.email, USERS.admin.password);
    await use(token);
  },

  editorToken: async ({ request }, use) => {
    const token = await getAuthToken(request, USERS.editor.email, USERS.editor.password);
    await use(token);
  },

  viewerToken: async ({ request }, use) => {
    const token = await getAuthToken(request, USERS.viewer.email, USERS.viewer.password);
    await use(token);
  },

  tokenFor: async ({ request }, use) => {
    const fn = async (role: UserRole) => {
      const user = USERS[role];
      return getAuthToken(request, user.email, user.password);
    };
    await use(fn);
  },
});

export { expect };
