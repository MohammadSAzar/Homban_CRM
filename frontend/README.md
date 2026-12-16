# Homban frontend F0.2-FE

React + TypeScript + Vite advisor shell with real customer browser-session authentication.
F0.1 was owner-verified; F0.2-FE is authored and awaits owner verification. No backend,
PPKS or product permission changes. Feature/quick-add screens remain unavailable placeholders.

## Local setup (owner executed)

Use the existing project Node/npm environment (Node 22.12+ baseline). From frontend/,
run npm install to install the new test-only jsdom dependency and update package-lock.json;
review that lockfile before committing. Codex did not install dependencies or regenerate
it. Runtime dependencies are unchanged.

Copy .env.example to .env.local, then set:

- HOMBAN_DJANGO_ORIGIN: loopback Django origin, default http://127.0.0.1:8000.
- HOMBAN_DEV_WORKSPACE_SLUG: an existing LOCAL Workspace slug when Django's explicit
  development-only header fallback is enabled. Leave empty for trusted host mapping.

No passwords/tokens/secrets belong in these files. The variables are server-side Vite
configuration, not VITE_* browser values. Never commit .env.local.

Django must already have its normal development environment, applied session schema,
active Workspace and valid customer credentials. This task does not provision any.
Start Django in a separate terminal with the existing development settings. Start Vite
with npm run dev; visit http://127.0.0.1:5173. Use one consistent browser hostname.

The development /api/ proxy permits only localhost/127.0.0.1 targets, strips client tenant
headers and injects only the explicitly configured slug. It preserves Host and Origin so
Django's same-origin CSRF checks apply; there is no CORS bypass or Origin rewriting.
Changing a slug cannot switch an authenticated session's Workspace. Log in with the
appropriate local credentials after configuration changes. Do not mix Workspaces on the
same development hostname; cookies are host-scoped, not port-scoped.

No development proxy is included in build output or enabled by npm run preview. A static
production/preview host must separately route /api to Django and fall back to index.html
for frontend routes. Production requires HTTPS and the existing secure-cookie/host policy.
Do not change backend cookie or CSRF settings to work around a misconfigured proxy.

## API contract

All calls use same-origin relative URLs, credentials: same-origin, no-store, and reject
redirects. No bearer Authorization header or browser-controlled Workspace header is sent.

| Method/path | Use |
| --- | --- |
| GET /api/v1/auth/session/csrf/ | Obtain masked csrf_token before an unsafe request |
| POST /api/v1/auth/session/login/ | username/password; rotated csrf_token on success |
| GET /api/v1/auth/me/ | Restore current user/Workspace from HttpOnly session cookie |
| POST /api/v1/auth/session/logout/ | Empty object; 204 confirms current-session logout |
| POST /api/v1/auth/session/activity/ | Empty object; 204 renews idle time only |

CSRF is held only in memory and sent as X-CSRFToken. Login replaces it with the rotated
value. A 403 clears the token for the next explicit attempt; rejected mutations are never
automatically replayed. A 15-second request timeout becomes a retryable unavailable state.
The server may have completed a timed-out POST; the UI does not claim success or blindly retry.

## Session lifecycle and privacy

Startup and page reload query me; no JWT, password, cookie value or identity is persisted
in localStorage/sessionStorage. Browser restart persistence comes solely from the server
cookie, subject to browser policy and backend expiry. No API mocks are imported in production.
The shell retains only identity/display role and Workspace fields, not owner flags or phone.
Role text is informational, never authorization. NULL Workspace mode is explicitly labelled.

Loading, anonymous, authenticated and unavailable are separate states. Network/server
failure hides protected content behind retry without asserting logout. Login errors are
safe Persian messages, not raw server exception text. Password input is cleared on submit.
No external return URLs are accepted. Root still lands at files >=64rem and home below;
explicit navigation routes are preserved. No new manager or capability semantics are added.

Logout sends the real request and invalidates outstanding frontend results before awaiting
it. Success clears identity and signals other tabs. A 401 means the session is already
invalid, not that logout succeeded. Failed logout shows retry and session-check choices;
it never claims server revocation. Request generations prevent delayed me/login/activity
results from restoring state after logout or a cross-tab identity change.

BroadcastChannel carries only signed-out/session-changed signals, no credentials or user
payloads. A new login in another tab triggers me rather than trusting identity from messages.
Foreground, visibility and pageshow events revalidate sessions without renewing idle time.
Without BroadcastChannel, other tabs revalidate on their next foreground/pageshow event or
API activity; instantaneous cross-tab UI clearing is not guaranteed. Backend access checks
remain authoritative. Concurrent fresh credential logins create new server sessions; the
frontend cannot undo a server response's Set-Cookie or cancel already committed requests.

Only trusted pointerdown or non-repeating keydown in a focused, visible document triggers
activity, at most once per five minutes per tab with one request in flight. No timer,
background poll, synthetic event or visibility event renews activity. Backend absolute
expiry remains thirty days and idle policy seven days as currently configured. Five-minute
coalescing has up to five minutes of last-interaction granularity. This is not human/bot proof.

## Owner verification

Run individually: npm run typecheck; npm test; npm run build; npm run dev.
New focused modules: src/auth/api.test.ts, store.test.ts, activity.test.ts, channel.test.ts,
ui.test.tsx. Existing src/navigation.test.ts remains unchanged. Test doubles are confined
to tests. jsdom tests verify form and route behavior; they cannot prove real cookie persistence.

Browser acceptance with the real local backend:

1. Open a protected route without a session: login appears and no protected shell flashes.
2. Submit empty/wrong credentials; check Persian errors, keyboard focus and password clearing.
3. Log in; verify me identity, desktop files/mobile home, and explicit-route restoration.
4. Reload and restart the browser: valid persistent session restores without another login.
5. Open two tabs. Logout in one; verify the other clears its shell and Back does not reveal it.
6. Stop the local API temporarily: session checks show unavailable, not a successful logout.
   Restore it and retry. Repeat while logging out; inspect the explicit failure message.
7. Watch the network: CSRF before login, rotated header on subsequent POSTs, no JWT headers,
   no external requests and no automatic POST retries. No password/token appears in storage.
8. Leave a tab idle/backgrounded: no activity polling. Interact: one coalesced activity request.
9. Verify backend-invalidated/expired sessions return to login on the next check; a 403 remains
   a distinct permission/security error. Do not alter production data to test this.
10. Check 320px/390px/768px/1280px, 200% zoom, keyboard navigation and a mobile browser.

Session expiry, cookie Secure behavior and full restart/cross-tab timing need actual browser
acceptance; no automated test/build/typecheck or browser execution was performed by Codex.
# F0.3-B: read-only canonical Files

The `/files` route uses `GET /api/v1/property-files/` through the existing same-origin
development proxy and browser session. Only `transaction_type`, `status`,
`is_valuable`, and `page` are sent. The backend fixes page size at 50 and orders
newest first. No additional environment variables or dependencies are required.

Desktop tables and mobile cards share one list response. No contacts, addresses,
notes, images, detail fetches, mutation controls, search, or Matching actions are
included. A genuinely empty authorized scope is expected and requires no seed data.
Financial decimal strings are formatted without floating-point conversion.

An endpoint 401 can trigger one automatic session recheck per authentication
generation. Repeated Files 401s with a successful `/me/` produce an explicit retry
state instead of a remount loop. Files 403 and temporary failures do not log out the
user. Requests are aborted and stale completions ignored on request/auth changes.
No Files result is persisted in browser storage.

Verification is owner-run and pending: run `npm run typecheck`, `npm test`, and
`npm run build` separately from `frontend/`. Check desktop/mobile layouts, keyboard
controls, real empty results, filters, pagination, expiry, outage/retry, and cross-tab
logout in the local browser. DOM tests cover both presentation structures; actual
responsive CSS, browser cookies, and backend integration require browser acceptance.
