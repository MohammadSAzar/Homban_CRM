# Customer browser sessions (F0.2-BE)

Implementation authored; owner verification pending. Existing JWT login/refresh
remain available unchanged. Browser sessions use Django's database session table,
not a new business model. No frontend integration is included.

## HTTP contract

All paths below have prefix `/api/v1/auth/`. Auth responses, including errors,
are private/no-store and vary on Cookie/Authorization.

| Method/path | Body and success | Errors |
| --- | --- | --- |
| GET session/csrf/ | No body; 200 `{csrf_token: string}` and HttpOnly CSRF cookie | Standard method handling |
| POST session/login/ | Strict username/password; 200 `{csrf_token: string}` and persistent session cookie | 400 invalid input; 401 credentials/Workspace; 403 CSRF |
| POST session/logout/ | Empty object; 204; deletes current database session and cookie | 401 absent/invalid/expired session, including reuse; 403 CSRF; 400 extra input |
| POST session/activity/ | Empty object; 204; renews idle timestamp only | Same as logout |
| GET me/ | Existing current-user shape, 200 | 401 invalid session; current JWT behavior retained |

Bootstrap a masked CSRF token before login. Send `X-CSRFToken` on every unsafe
cookie-authenticated request, including anonymous login. Login rotates CSRF;
replace the in-memory token with the returned value. Bootstrap does not renew
the session. Login/CSRF are public endpoints (as JWT token endpoints are); logout
and activity accept browser cookies only and reject Authorization headers.

Global customer API authentication selects JWT when an Authorization header is
present; it never falls through to a cookie if that header fails or uses an
unsupported scheme. Cookie-only requests require a customer marker, configured
authentication backend, Django password hash, active current membership, matching
bound Workspace and matching trusted request Workspace. Internal admin sessions
lack the customer marker and cannot enter customer APIs. Roles/capabilities and
object privacy remain enforced by existing services. NULL mode is not rejected
at login (unchanged); feature-specific capability policies still apply.

## Persistence, expiry and concurrency

Configurable `CUSTOMER_SESSION_IDLE_SECONDS` defaults to seven days;
`CUSTOMER_SESSION_ABSOLUTE_SECONDS` defaults to thirty days. Login stores server
timestamps and a Workspace binding in the signed session data. Cookie and database
expiry have a fixed absolute deadline. Both timeouts are checked on each session
authentication. Changing configured durations can shorten existing sessions;
increasing them does not extend an existing database/cookie absolute deadline.

Only explicit CSRF-protected activity POSTs renew idle time. Future frontend code
must emit these from recent foreground interaction, coalesced rather than on every
keystroke; polling, timers, visibility alone and background fetches must not emit
them. A server cannot prove human interaction from an HTTP request. This endpoint
is an explicit activity signal, not bot detection; the absolute limit applies even
to continuously emitted signals. No trusted-device extension is implemented.

Activity and logout lock the same existing Session row; activity revalidates current
state under that lock and updates only its encoded data. It never creates a row,
extends absolute expiry or modifies request.session for middleware to save later.
Logout deletes the row and flushes Django's session. A stale Django database-session
save uses force_update and fails instead of reinserting a deleted key. Already
authorized business requests may complete during logout; no cancellation or business
operation lock is promised. Authentication and business writes retain their existing
current-state checks. Session locks are not held across CRM operations.

Password changes invalidate the Django session auth hash. Configured SECRET_KEY
fallback hashes are accepted, as in Django; removing fallback keys can require
reauthentication. Logout is current-browser only, not logout-all-devices and not
revocation of independently issued JWTs. Browser session login always replaces
the prior identifier; concurrent fresh credential logins remain separate logins.

## Development and production

Base/production cookies are Secure, HttpOnly, SameSite=Lax, host-only, path `/`,
named `__Host-homban_session` and `__Host-homban_csrf`. Development alone uses
non-prefixed names and permits HTTP. SESSION_SAVE_EVERY_REQUEST is disabled.
Session engine must remain Django database storage. No cookie credential is stored
in JavaScript, localStorage or frontend environment variables.

Deploy frontend and API on the same tenant origin with HTTPS and exact trusted
host mapping. Configure ALLOWED_HOSTS, CUSTOMER_WORKSPACE_HOSTS and correctly
controlled proxy HTTPS handling. Do not enable wildcard credentialed CORS or
trust arbitrary forwarded hosts. Keep CSRF trusted origins minimal; same-origin
requests need no extra trusted-origin entry. Deployment remains separate work.

For Vite development, proxy `/api` to local Django. Preserve the configured host
mapping, or use the existing explicitly enabled header fallback with an existing
Workspace slug on every browser-session request. A changed header cannot switch a
session's Workspace. Header fallback must stay disabled in production. Local HTTPS
is required to exercise production Secure cookie behavior faithfully.

Django admin shares the global session middleware/cookie configuration. A customer
login deliberately replaces the existing browser session on that host. Internal
admin sessions never authorize customer API access; use separate admin/customer
origins operationally when simultaneous browser identities are required. No admin
authentication behavior or tenant business authorization was otherwise redesigned.
The WorkspaceIdentityBackend session-user loader is explicitly internal-only
(active, Workspace-less staff), for both sync and async loading. Customer sessions
are authenticated separately by the API authenticator; even customer staff or
superuser flags cannot turn a browser customer login into Django admin access.

Expired-session cleanup (`clearsessions`) remains an operator responsibility, not
an authentication prerequisite: expired records are rejected even before cleanup.
Existing session-table migrations must already be applied; no new migration is
authored. Test database and production migration state were not inspected.

## Verification

New tests: `apps/accounts/tests/test_browser_sessions.py` and
`apps/accounts/tests/test_browser_session_concurrency.py`. The overlap tests require
real MySQL, independent connections and READ COMMITTED; no sleeps establish order.
Rerun existing account API/Workspace identity and authorization regressions and the
full backend suite externally. No tests or management checks were executed by Codex.
