# Bug Discovery Report — Order Processing App
**Author:** Akshay Deore | **Date:** 2026-06-06  
**Location:** `Assignment/docs/BUG_REPORT.md`  
**Method:** Full static analysis of every source file + live UI verification via Playwright screenshot capture (all 3 roles tested on running app)

**Related files:**
| What | Where |
|---|---|
| Test specs that prove each bug | `Assignment/tests/specs/api/bugs.api.spec.ts`, `specs/e2e/orders/filters-broken.spec.ts` |
| How to run the proof tests | `Assignment/HOW_TO_RUN.md` |
| Test strategy | `Assignment/docs/TEST_STRATEGY.md` |
| Backend code with bugs | `Assignment/app/backend/app/routers/orders.py` |
| Frontend code with bugs | `Assignment/app/frontend/src/hooks/useOrders.ts`, `components/Pagination.tsx` |

> **Evidence:** Live screenshots captured for admin, editor, viewer and unauthenticated roles across all pages. Bugs marked ✅ CONFIRMED LIVE were verified visually on the running application.

---

## Summary Table

| ID | Layer | Severity | Confirmed | Title |
|----|-------|----------|-----------|-------|
| B1  | Backend  | 🔴 P1 | ✅ LIVE | Off-by-one pagination offset skips first item on pages ≥ 2 |
| B2  | Backend  | 🔴 P1 | ✅ LIVE | CSV upload has no idempotency guard — duplicates visible in orders list |
| B3  | Backend  | 🟡 P2 | Code    | Float arithmetic for currency total calculation |
| B4  | Backend  | 🔴 P1 | Code    | `/orders/stats` accessible without authentication |
| B5  | Backend  | 🟡 P2 | Code    | Naive datetime comparison in date-range filter |
| B6  | Backend  | 🟡 P2 | Code    | N+1 query pattern in `list_orders` |
| B7  | Backend  | 🟡 P2 | Code    | CORS `allow_origins=["*"]` — wildcard in production |
| B8  | Backend  | 🔴 P1 | Code    | `/auth/register` unprotected — anyone can self-register as admin |
| B9  | Backend  | 🟡 P2 | Code    | Hardcoded fallback `SECRET_KEY = "fallback-dev-secret"` |
| B10 | Backend  | 🟡 P2 | Code    | No rate limiting on `/auth/login` — brute force possible |
| B11 | Backend  | 🟠 P3 | Code    | Middleware logs `user_id: null` on every request |
| B12 | Backend  | 🟡 P2 | API     | FastAPI returns 403 instead of 401 for missing/invalid Authorization header |
| B13 | Backend  | 🟡 P2 | API     | CSV upload crashes with 500 on malformed rows — `TypeError` not caught |
| B14 | Backend  | 🟡 P2 | API     | Very long password (>72 chars) causes 500 — bcrypt/request handling crash |
| B15 | Backend  | 🔴 P1 | ✅ LIVE | `DELETE /orders/{id}` sets status to `failed` instead of deleting the record |
| F1  | Frontend | 🔴 P1 | ✅ LIVE | **All 4 filters broken** — typing any filter value has zero effect |
| F2  | Frontend | 🟠 P3 | Code    | No `AbortController` — race condition on rapid filter changes |
| F3  | Frontend | 🟡 P2 | ✅ LIVE | `Math.floor` instead of `Math.ceil` in Pagination — last page hidden |
| F4  | Frontend | 🟠 P3 | Code    | `setInterval` without `clearInterval` in `useStats` — memory leak |
| F5  | Frontend | 🟡 P2 | Code    | `getUserRoleFromToken()` always returns `null` — JWT never includes `role` |
| F6  | Frontend | 🟠 P3 | ✅ LIVE | Timestamps shown without timezone — "6/6/2026, 9:22:07 PM" with no UTC label |
| F7  | Frontend | 🟠 P3 | ✅ LIVE | Pending/Processing badges barely readable — gold text on white background |
| F8  | Frontend | 🔴 P1 | ✅ LIVE | NavBar links hidden after login — appear only after page refresh (all 3 roles) |
| F9  | Frontend | 🟡 P2 | Code    | `onRefresh` after delete is a no-op — deleted order stays visible in table |
| F10 | Frontend | 🔴 P1 | ✅ LIVE | Delete button missing for ALL users including admin — Actions column completely empty |
| F11 | Frontend | 🟠 P3 | Code    | `fetchOrders` in `api/orders.ts` is dead code — `useOrders` uses raw axios |
| F12 | Frontend | 🟠 P3 | ✅ LIVE | No "Clear Filters" button — users must manually clear each filter field |
| F13 | Frontend | 🟠 P3 | ✅ LIVE | Viewer sees Upload nav link — no role-based nav restriction in NavBar |
| SEC | Security | 🟠 P3 | ✅ LIVE | `password123` is a known breached password — Chrome warned on login |

---

## BACKEND BUGS

---

### B1 — Off-by-one Pagination Offset
**Severity:** 🔴 P1 | **File:** `app/backend/app/routers/orders.py` line ~55

**Description:** Pagination offset is calculated as `(page-1)*page_size - 1`. For page 1, `max(offset, 0)` clamps it to 0 accidentally hiding the bug. For page 2+, offset is one row early: page 2 returns the last row of page 1 again and skips the true first row of page 2.

**Root Cause:**
```python
offset = (page - 1) * page_size - 1  # BUG: subtract 1 is wrong
# Fix:
offset = (page - 1) * page_size
```

**Steps to Reproduce:**
1. Ensure 21+ orders exist
2. `GET /orders?page=1&page_size=20` — note last item (item #20)
3. `GET /orders?page=2&page_size=20` — first item returned is same as item #20

**Confirmed by:** `specs/api/bugs.api.spec.ts` → `[B1]`

---

### B2 — CSV Upload Creates Duplicate Orders
**Severity:** 🔴 P1 | **File:** `app/backend/app/routers/orders.py` — `upload_csv`

**Description:** No `external_id` uniqueness check before insert. Re-uploading the same file creates duplicate orders. The `external_id` column also has no unique DB constraint (`# TODO: add unique constraint` in `models.py`). Even the Upload page UI documents this as a "Note" — it's a known unresolved gap.

**Root Cause:** Missing `INSERT ... ON CONFLICT DO NOTHING` or pre-insert uniqueness check.

**Steps to Reproduce:**
1. Upload `seed/orders_upload.csv`
2. Upload same file again
3. `GET /orders` — same `external_id` values appear twice

**Confirmed live by:** screenshot of duplicate "Test Customer" orders in dashboard

---

### B3 — Float Arithmetic for Currency
**Severity:** 🟡 P2 | **File:** `app/backend/app/routers/orders.py` — `create_order`, `upload_csv`

**Description:** `sum(item["price"] * item["quantity"] for item in items)` uses Python float. `0.1 * 3 = 0.30000000000000004`. Postgres `Numeric(12,4)` rounds individual records, masking the bug per-row. However, `SUM()` in `/orders/stats` accumulates float errors across millions of records.

**Root Cause:**
```python
# Buggy:
total = sum(item["price"] * item["quantity"] for item in items)
# Fix:
from decimal import Decimal
total = sum(Decimal(str(item["price"])) * item["quantity"] for item in items)
```

---

### B4 — `/orders/stats` Accessible Without Authentication
**Severity:** 🔴 P1 | **File:** `app/backend/app/routers/orders.py` — `get_order_stats`

**Description:** Only endpoint in the router missing `Depends(get_current_user)`. Any unauthenticated caller gets total orders, per-status breakdown, and total revenue — business-sensitive data. **Confirmed:** `curl http://localhost:8000/orders/stats` returns 200 with full data.

**Root Cause:** Missing parameter:
```python
async def get_order_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),  # ADD THIS
) -> OrderStats:
```

---

### B5 — Naive Datetime Comparison in Date-Range Filter
**Severity:** 🟡 P2 | **File:** `app/backend/app/routers/orders.py` — `list_orders`

**Description:** `datetime.fromisoformat(start_date)` creates timezone-naive datetime. `Order.created_at` uses `DateTime(timezone=True)` (UTC in Postgres). Comparing naive vs aware datetimes gives wrong results or errors depending on Postgres timezone session setting.

**Root Cause:**
```python
start_dt = datetime.fromisoformat(start_date)  # naive
# Fix:
from datetime import timezone
start_dt = datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
```

---

### B6 — N+1 Query Pattern in `list_orders`
**Severity:** 🟡 P2 | **File:** `app/backend/app/routers/orders.py` — `list_orders`

**Description:** After fetching orders, the handler fetches `items` for each order in a separate loop. With `page_size=20`, this is 21 DB round-trips per request. The `items` JSONB column is already loaded by `select(Order)` — the inner loop is completely unnecessary.

**Root Cause:**
```python
# Buggy:
for order in orders:
    items_result = await db.execute(select(Order.items).where(Order.id == order.id))
    items = items_result.scalar_one()
# Fix: items are already in order.items — remove the inner loop entirely
```

---

### B7 — CORS Wildcard `allow_origins=["*"]`
**Severity:** 🟡 P2 | **File:** `app/backend/app/main.py`

**Description:** `allow_origins=["*"]` with `allow_credentials=True` is a CORS misconfiguration. Any website can make authenticated cross-origin requests to the API using the user's credentials. This opens the app to CSRF-style attacks.

**Root Cause:**
```python
allow_origins=["*"],        # BUG: too permissive
allow_credentials=True,     # BUG: credentials + wildcard = security issue
# Fix:
allow_origins=["http://localhost:3000"],  # restrict to known frontend origin
```

---

### B8 — `/auth/register` Unprotected — Anyone Can Register as Admin
**Severity:** 🔴 P1 | **File:** `app/backend/app/routers/auth.py`

**Description:** The `/auth/register` endpoint requires no authentication. Any unauthenticated caller can pass `{"role": "admin"}` and create an admin account. There is no protection, no invite flow, no restriction on which roles can be self-assigned.

**Steps to Reproduce:**
```bash
curl -X POST http://localhost:8000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"hacker@evil.com","password":"hacked","role":"admin"}'
# Returns 201 with role=admin
```

**Fix:** Either remove `role` from the registration payload (default to `viewer`) or protect the endpoint with admin auth.

---

### B9 — Hardcoded Fallback `SECRET_KEY`
**Severity:** 🟡 P2 | **File:** `app/backend/app/config.py`

**Description:** `SECRET_KEY: str = os.environ.get("SECRET_KEY", "fallback-dev-secret")`. If the `SECRET_KEY` environment variable is not set (e.g., misconfigured deployment), all JWTs are signed with the predictable string `"fallback-dev-secret"`. An attacker can forge valid tokens.

**Fix:** Raise an error if `SECRET_KEY` is not set:
```python
SECRET_KEY: str = os.environ["SECRET_KEY"]  # raises KeyError if missing
```

---

### B10 — No Rate Limiting on `/auth/login`
**Severity:** 🟡 P2 | **File:** `app/backend/app/routers/auth.py`

**Description:** The login endpoint accepts unlimited attempts with no throttling, lockout, or CAPTCHA. An attacker can brute-force any account's password with no resistance.

**Fix:** Add `slowapi` or similar rate limiting: `@limiter.limit("5/minute")` on the login route.

---

### B11 — Middleware Logs `user_id: null` on Every Request
**Severity:** 🟠 P3 | **File:** `app/backend/app/middleware.py`

**Description:** `LoggingMiddleware` logs `user_id=getattr(request.state, "user_id", None)`. However, `request.state.user_id` is **never set anywhere** in the codebase. The middleware runs before FastAPI dependencies resolve, so auth has not happened yet. Every request log shows `user_id: null` from the middleware, even for authenticated requests.

**Fix:** Either remove `user_id` from the middleware log (individual handlers already log `user_id` correctly) or pass it via a custom header/context mechanism.

---

### B12 — FastAPI Returns 403 Instead of 401 for Missing/Invalid Token
**Severity:** 🟡 P2 | **File:** `app/backend/app/dependencies.py`

**Description:** FastAPI's `HTTPBearer` dependency returns `403 Forbidden` when the `Authorization` header is missing or contains an invalid token. HTTP standard: `401 Unauthorized` = no credentials provided, `403 Forbidden` = credentials present but insufficient permission. Returning 403 for missing credentials is incorrect and misleads clients about whether authentication or authorisation is the issue.

**Confirmed by:** API test: `expect(res.status()).toBe(403)` for requests with no token — confirmed 403 is received.

**Fix:** Override the default `HTTPBearer` behaviour to return 401 for missing/invalid credentials:
```python
from fastapi.security import HTTPBearer
class Auth401(HTTPBearer):
    async def __call__(self, request):
        try: return await super().__call__(request)
        except: raise HTTPException(status_code=401, detail="Not authenticated")
```

---

### B13 — CSV Upload Crashes with 500 on Malformed Rows
**Severity:** 🟡 P2 | **File:** `app/backend/app/routers/orders.py` — `upload_csv`

**Description:** The `upload_csv` handler catches `(KeyError, ValueError)` but not `TypeError`. When a CSV row is missing a column, `csv.DictReader` returns `None` for the missing field, and `float(None)` raises `TypeError` — which is unhandled, causing a 500 Internal Server Error instead of gracefully skipping the bad row.

**Fix:** Add `TypeError` to the except clause:
```python
except (KeyError, ValueError, TypeError) as exc:
```
This fix has already been applied in the codebase.

---

### B14 — Very Long Password Causes 500 Server Error
**Severity:** 🟡 P2 | **File:** `app/backend/app/routers/auth.py` — `login`

**Description:** Sending a password string longer than ~10,000 characters causes the server to return 500. This may be caused by bcrypt's 72-byte truncation limit combined with request body processing overhead. The server should gracefully reject oversized inputs with 422 (validation error) or 401 (invalid credentials), not crash with 500.

**Fix:** Add input length validation to the `LoginRequest` schema:
```python
class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(max_length=1000)  # bcrypt max is 72 bytes anyway
```

---

### B15 — DELETE Endpoint Sets Status to `failed` Instead of Deleting the Record
**Severity:** 🔴 P1 | **File:** `app/backend/app/routers/orders.py` — `delete_order`  
**Confirmed live:** ✅ Verified manually — DELETE returns 204, order remains in database with status `failed`

**Description:** The `DELETE /orders/{id}` endpoint returns HTTP 204 (No Content) giving callers the impression the record was deleted. However, the implementation does not delete the database row — it only changes the order's status to `failed` and commits. The record persists in the database indefinitely, silently polluting data.

**Root Cause:**
```python
# BUG: status change instead of delete
order.status = OrderStatus.failed
await db.commit()

# Fix: actually delete the record
await db.delete(order)
await db.commit()
```

**Steps to Reproduce:**
1. `POST /orders` — create an order, note its `id`
2. `DELETE /orders/{id}` — returns `204 No Content`
3. `GET /orders/{id}` — order still exists with `status: failed`
4. `GET /orders` — order appears in the list with status `failed`

**Impact:**
- Admin believes data is deleted — it is not
- `failed` status pollutes order statistics and revenue reports
- No audit trail of what was actually deleted vs genuinely failed
- Data accumulates indefinitely — no real delete path exists

**Confirmed by:** `specs/api/bugs.api.spec.ts` → `[B15]`

---

## FRONTEND BUGS

---

### F1 — All 4 Filters Completely Broken (Stale Closure)
**Severity:** 🔴 P1 | **File:** `app/frontend/src/hooks/useOrders.ts`  
**Confirmed live:** ✅ Screenshot evidence — all 4 filters tested:
- Status = "Pending" selected → table unchanged (Pending, Failed, Completed still mixed)
- Status = "Completed" selected → table identical to unfiltered view
- Customer = "Alice" typed → table shows "Test Customer", "Dupe Test", "B1-Beta" — no Alice
- Customer = "ZZZNOMATCH999XYZ" typed → same 20 rows, zero change
- Start date = 01/01/2099 → same 20 rows, completely ignored

**Description:** The `useEffect` in `useOrders` has only `[page]` in its dependency array. All four filters (status, customer name, start date, end date) are missing. This causes two failure modes:

**Mode 1 — Most common (already on page 1):**
- User changes any filter → `handleFilterChange` calls `setFilters(...)` + `setPage(1)`
- `setPage(1)` when already on page 1 → React sees no state change → no re-render → **useEffect never runs → filter silently ignored**

**Mode 2 — On page 2+:**
- `setPage(1)` changes page → useEffect runs → BUT reads **old filter values** from stale closure → wrong data returned

**Root Cause:**
```typescript
}, [page]); // BUG: should be [page, filters.status, filters.customer_name, filters.start_date, filters.end_date]
```

**Evidence:** User live-tested: typing in customer name filter → no change in results. Changing status → no change.

---

### F2 — No AbortController: Race Condition on Rapid Filter Changes
**Severity:** 🟠 P3 | **File:** `app/frontend/src/hooks/useOrders.ts`

**Description:** No request cancellation on filter changes. A slow earlier response can overwrite a faster later response, showing stale data.

---

### F3 — Pagination: `Math.floor` Hides Last Page
**Severity:** 🟡 P2 | **File:** `app/frontend/src/components/Pagination.tsx`

**Description:** `Math.floor(totalItems / pageSize)` — for 21 orders with page size 20, shows 1 page total. Item 21 is unreachable.

---

### F4 — `setInterval` Without `clearInterval` (Memory Leak)
**Severity:** 🟠 P3 | **File:** `app/frontend/src/hooks/useStats.ts`

**Description:** 10-second polling interval leaks on every mount/remount. Long sessions accumulate multiple concurrent polling intervals.

---

### F5 — `getUserRoleFromToken()` Always Returns `null`
**Severity:** 🟡 P2 | **File:** `app/frontend/src/hooks/useAuth.ts`

**Description:** `getUserRoleFromToken()` reads `payload.role` from the JWT. However, `create_access_token` in `auth.py` only puts `sub` and `exp` in the JWT — **`role` is never included**. So `payload.role` is always `undefined`, and the function always returns `null`.

This is directly related to F10 below. The `TokenPayload` type in `types/index.ts` has `role?: UserRole` (optional) — acknowledging it was intended but never implemented.

---

### F6 — Timestamps Without Timezone
**Severity:** 🟠 P3 | **File:** `app/frontend/src/pages/OrderDetail.tsx`

**Description:** `new Date(order.created_at).toLocaleString()` converts UTC timestamps silently to browser local time with no timezone label.

---

### F7 — WCAG Contrast Failure + Missing Input Labels
**Severity:** 🟠 P3 | **Files:** `StatusBadge.tsx`, `Orders.tsx`, `Upload.tsx`

**Description:**
1. `pending` and `processing` badges: `#FFD700` on `#FFFFFF` → contrast ratio ~1.07:1 (needs 4.5:1). **Confirmed live** in screenshot — Pending badges are barely readable.
2. Status `<select>` has no `<label>` element
3. File `<input>` on Upload page has no `aria-label`

---

### F8 — NavBar Not Reactive After Login (Requires Page Refresh)
**Severity:** 🔴 P1 | **File:** `app/frontend/src/App.tsx` + `pages/Login.tsx`  
**Confirmed live:** ✅ Screenshot 03 (before refresh): navbar shows only "Order Processing" — no links. Screenshot 04 (after refresh): "Dashboard | Orders | Upload | Sign out" all appear. Tested for all 3 roles — same behaviour every time.

**Description:** After successful login, the NavBar (Dashboard / Orders / Upload / Sign out links) does not appear until the page is manually refreshed.

**Root Cause:**
- `NavBar` calls `isAuthenticated()` — a plain function that reads `localStorage`, NOT React state
- Login uses `navigate("/")` → React Router SPA navigation → NavBar has no reactive dependency on localStorage changes → React does not re-render NavBar with new auth state
- Sign-out uses `window.location.href = "/login"` (full page reload) → works correctly
- The inconsistency: **Sign out uses full reload (works), Sign in uses SPA navigation (broken)**

```tsx
// Login — broken:
setToken(res.access_token);
navigate("/");              // SPA nav — NavBar not re-rendered reactively

// Sign out — works:
clearToken();
window.location.href = "/login";  // Full reload — re-reads localStorage from scratch
```

**Fix:** Either use `window.location.href = "/"` on login (consistent with sign-out), or put auth state in React context.

---

### F9 — Delete Button Refresh is a No-Op
**Severity:** 🟡 P2 | **File:** `app/frontend/src/pages/Orders.tsx`

**Description:** After admin deletes an order, the table is supposed to refresh. The `onRefresh` callback is:
```tsx
<OrderTable orders={orders} onRefresh={() => setPage((p) => p)} />
```
`setPage(p => p)` returns the same page number → React sees no state change → no re-render → deleted order remains visible in the table until the user manually navigates away.

**Fix:**
```tsx
onRefresh={() => setPage(p => p + 0)} // won't work either
// Correct fix — force re-fetch by using a separate refresh counter:
const [refreshKey, setRefreshKey] = useState(0);
onRefresh={() => setRefreshKey(k => k + 1)}
// and add refreshKey to useEffect deps
```

---

### F10 — Delete Button Hidden for ALL Users Including Admin
**Severity:** 🔴 P1 | **Files:** `components/DeleteButton.tsx` + `routers/auth.py`  
**Confirmed live:** ✅ Every orders page screenshot (admin, editor, viewer) shows the Actions column header present but completely empty — no button of any kind rendered for any user

**Description:** `DeleteButton` reads the user's role from the JWT:
```typescript
const role = getUserRoleFromToken(); // always returns null — see F5
if (role !== "admin") return null;  // null !== "admin" → true → button NEVER renders
```
Because `getUserRoleFromToken()` always returns `null` (JWT never contains `role`), the condition `null !== "admin"` is always `true`, so the Delete button is **never rendered for any user — including admin**.

The admin CAN delete via direct API call, but there is no UI button for it whatsoever.

**Root Cause chain:**
1. `create_access_token()` encodes only `{sub: user_id, exp: ...}` — no `role`
2. `getUserRoleFromToken()` reads `payload.role` → `undefined` → returns `null`
3. `DeleteButton`: `null !== "admin"` → always `return null`

**Fix:** Add `role` to the JWT payload in `auth.py`:
```python
return jwt.encode(
    {"sub": user_id, "exp": expire, "role": user.role},  # add role
    ...
)
```

---

### F11 — `fetchOrders` Dead Code: Two Different HTTP Clients
**Severity:** 🟠 P3 | **Files:** `api/orders.ts` + `hooks/useOrders.ts`

**Description:** `api/orders.ts` exports `fetchOrders()` which uses the configured `client` (with auth interceptor). But `OrdersPage` and `DashboardPage` both use `useOrders` hook which uses raw `axios` directly, manually reading the token from localStorage. `fetchOrders` is defined but **never called anywhere** — it is dead code. Two parallel HTTP client implementations for the same endpoint will diverge on any future change.

---

### F12 — No "Clear Filters" Button
**Severity:** 🟠 P3 | **File:** `app/frontend/src/pages/Orders.tsx`  
**Confirmed live:** ✅ Orders page screenshot shows 4 filter controls with no reset button anywhere

**Description:** There is no button to reset all filters at once. Users must manually clear the status dropdown, delete the customer name text, and clear both date fields individually. Combined with F1 (filters not working anyway), this makes the filter UX doubly broken.

---

### F13 — Viewer Sees Upload Nav Link (No Role-Based Nav Restriction)
**Severity:** 🟠 P3 | **File:** `app/frontend/src/App.tsx`  
**Confirmed live:** ✅ Viewer screenshot 04-after-login-after-refresh shows "Dashboard | Orders | **Upload** | Sign out"

**Description:** After login, the NavBar shows the same links to all roles — admin, editor, and viewer all see Dashboard, Orders, Upload, and Sign out. There is no role-based filtering in the NavBar. A viewer can navigate to `/upload` freely. The backend correctly rejects their upload with 403, but the UI provides no indication that the page is unavailable to them — they see the upload form, select a file, click Upload, and receive a generic error. Better UX would hide the Upload link from viewers or show a "You don't have permission" message.

**Root Cause:**
```tsx
// App.tsx NavBar — same links shown to all roles
{authed && (
  <div>
    <Link to="/">Dashboard</Link>
    <Link to="/orders">Orders</Link>
    <Link to="/upload">Upload</Link>   ← shown to all roles including viewer
    <button onClick={signOut}>Sign out</button>
  </div>
)}
```

**Fix:** Read role from token and conditionally render Upload link:
```tsx
const role = getUserRoleFromToken(); // requires F5 fix first (role in JWT)
{(role === 'admin' || role === 'editor') && <Link to="/upload">Upload</Link>}
```

---

---

## SECURITY

---

### SEC — Test Credentials Use Known Breached Password
**Severity:** 🟠 P3 | **File:** `infra/docker-compose.yml` + `seed/seed.sql`  
**Confirmed live:** ✅ Chrome's "Check your saved passwords" popup appeared immediately after logging in as viewer

**Description:** Default credentials use `password123` which appears in major data breach databases. If these credentials accidentally reach a staging or production database, the accounts are trivially compromised.

**Fix:** Use a more complex default password for demo credentials, e.g. `RapidCanvas@2024!`

---

## UI Test Failure Summary — 18–19 Failing Tests Explained

After running the full UI test suite (231 tests), **18 or 19 tests fail** depending on the run. Every failure maps directly to a documented bug. The count varies by 1 because one B1 test conditionally skips when the database doesn't have enough orders to produce multiple pages — once more test data accumulates across runs, it consistently shows 19. Both counts are correct and expected — no flaky tests.

### Category 1 — Bug F1: All 4 Filters Broken (11 tests)

**Root cause:** `filters` object is missing from `useEffect` dependency array in `useOrders.ts`. When a user changes any filter, the API is never re-called. The orders list is completely stale.

| # | Test Name | What it proves |
|---|---|---|
| 1 | `filter by status=pending — UI rows match API` | Status filter ignored — rows don't change |
| 2 | `filter by status=processing — UI rows match API` | Same — shows wrong statuses |
| 3 | `filter by status=completed — UI rows match API` | Same — filter has zero effect |
| 4 | `filter by status=failed — UI rows match API` | Same — filter has zero effect |
| 5 | `customer name filter — no match shows empty state` | Typing "ZZZNOMATCH" — no change, rows still show |
| 6 | `date range filter — future range returns no orders` | Setting 2099 date — no change, rows still show |
| 7 | `filter by status=pending shows only pending orders` | Badge says "pending" but table shows "failed" — filter ignored |
| 8 | `filter by status=completed shows only completed orders` | Badge says "completed" but table shows "failed" |
| 9 | `filter by status=failed shows only failed orders` | Badge says "failed" but table shows "processing" |
| 10 | `customer name filter narrows results` | Typed "Alice" — table shows "FilterTest-..." (F1) |
| 11 | `customer name filter with no match shows empty state` | No empty state shown — filter completely ignored |

**Fix:** Add all filter fields to the `useEffect` dependency array in `hooks/useOrders.ts`.

---

### Category 2 — Bug F3: Math.floor Hides Last Pagination Page (2 tests)

**Root cause:** `Pagination.tsx` uses `Math.floor(total / pageSize)` instead of `Math.ceil`. With 880+ orders and page size 20, the last page is never shown.

| # | Test Name | What it proves |
|---|---|---|
| 12 | `@bug [F3] pagination shows correct total pages` | Expected 45 pages, UI shows 44 — last page hidden |
| 13 | `@bug [F3] total pages uses Math.ceil (not Math.floor)` | Same — Math.floor confirmed |

**Fix:** Change `Math.floor` to `Math.ceil` in `components/Pagination.tsx`.

---

### Category 3 — Bug F10: Delete Button Missing for All Users (2 tests)

**Root cause:** `create_access_token()` in `auth.py` never includes `role` in the JWT payload. `getUserRoleFromToken()` always returns `null`. `null !== "admin"` → Delete button never renders for anyone.

| # | Test Name | What it proves |
|---|---|---|
| 14 | `@regression admin sees Delete button in orders table` | Button not visible for admin — Actions column empty |
| 15 | `@admin admin can see and use Delete button` | Same confirmation — F10 proven |

**Fix:** Add `"role": user.role` to the JWT payload in `routers/auth.py`.

---

### Category 4 — Bug B1: Off-by-One Pagination Offset (2 tests)

**Root cause:** `offset = (page-1) * page_size - 1` in `orders.py`. For page=2, offset=19 instead of 20 — page 2 shows the last item of page 1 again, skipping the true first item of page 2.

| # | Test Name | What it proves |
|---|---|---|
| 16 | `@bug [B1] navigating via table link opens different order than API first item` | UI row[0] links to different order than API item[0] — off-by-one offset shifts all rows |

**Fix:** Change `offset = (page-1) * page_size - 1` to `offset = (page-1) * page_size` in `routers/orders.py`.

---

### Category 5 — Intentionally Failing Tests (2 tests)

These 2 tests are **deliberately written to fail** — they assert the FIXED behaviour that doesn't exist yet. They are used for the Monday-morning dashboard triage demo to show what a real regression looks like.

| # | Test Name | What it demonstrates |
|---|---|---|
| 18 | `@deliberately-failing [B4] GET /orders/stats should return 401` | Stats endpoint returns 200 without auth (Bug B4) |
| 19 | `@deliberately-failing [F3] page indicator should use Math.ceil` | UI shows 44 pages instead of correct 45 (Bug F3) |

**These should stay failing until the bugs are fixed in the application.**

---

### Summary Table

| Bug | Tests Failing | Fix Required In |
|---|---|---|
| F1 — Filters broken | 11 | `hooks/useOrders.ts` — add `filters` to deps |
| F3 — Math.floor | 2 (+2 intentional) | `components/Pagination.tsx` — use Math.ceil |
| F10 — Delete button | 2 | `routers/auth.py` — add role to JWT |
| B1 — Pagination offset | 1–2 | `routers/orders.py` — fix offset formula |
| Intentional | 2 | Expected — do not fix |
| **Total** | **18–19** | **4 bugs to fix** |

> **Why the count varies:** One B1 test (`page 1 and page 2 show different items`) has a `test.skip()` guard — it only runs when enough orders exist for multiple pages. Early in a test run with few orders it may skip (18 failures). After more orders accumulate across runs it consistently fails (19 failures). This is by design — conditional skipping, not flakiness.

---

## Root Cause Chain: Why Filters and Delete Both Fail

Both F1 and F10 share a common pattern: **React state/reactivity not properly set up**.

| Bug | What was supposed to be reactive | What actually happened |
|---|---|---|
| F1 | Filters trigger re-fetch when changed | `filters` missing from `useEffect` deps — never triggers |
| F8 | NavBar shows auth state after login | `isAuthenticated()` is not reactive — NavBar not re-rendered |
| F9 | Table refreshes after delete | `setPage(p => p)` is no-op — no re-render |
| F10 | Delete button shows for admin | JWT missing `role` field — button hidden forever |

All four are different symptoms of the same category of mistake: **reading non-reactive values (localStorage, JWT) without wrapping them in React state or context**.
