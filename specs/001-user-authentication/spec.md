# Feature Specification: User Authentication (Sign-in, Demo Login, Sign-up with Local Fallback)

**Feature Branch**: `001-user-authentication` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: corrected the user-resolution order (FR-009), the refresh sign-out conditions (FR-019), the sign-up validation and confirmation scenarios, the password-limit and session-lifetime statements, and the test-coverage attributions and counts; added the stale-cached-user edge case and withdrew FR-023/FR-024 as requirements.

> **Re-pinned 2026-12-14** to frontend develop 35bcb75: code citations name the package paths of spec 007; claims are not re-checked; citations of removed or changed code keep their commit.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign in before using editor or Hub (Priority: P1)

A user opening the application sees a sign-in screen. Only after a successful sign-in can they reach the model editor or the Inconsistency Hub. Credentials are checked first against the built-in demo account, then against accounts registered locally in this browser, and finally against the external Methodologist auth service.

**Why this priority**: Every other feature is placed behind this gate; without it nothing else is reachable.

**Independent Test**: Open the app with an empty browser storage, sign in with a valid account, and verify the editor is shown; sign out and verify the sign-in screen returns.

**Acceptance Scenarios**:

1. **Given** no stored session, **When** the app loads, **Then** a loading indicator is shown while the session is restored and afterwards the sign-in screen is shown instead of the editor or Hub.
2. **Given** the sign-in screen, **When** the user submits with an empty username or empty password, **Then** the message "Please enter username and password." is shown and no request is made.
3. **Given** valid credentials accepted by the auth service, **When** the user submits, **Then** the returned access/refresh tokens are stored, the user is resolved as in FR-009 (a user already cached in browser storage wins; otherwise the profile is fetched from the auth service or derived from the token), and the editor is shown (packages/shell/src/auth/services/auth-service.ts:50-69, packages/shell/src/auth/context/AuthContext.tsx:118-166).
4. **Given** the auth service rejects the credentials, **When** the user submits, **Then** the server's error message (JSON `message`/`error`, raw body, or HTTP status text) is shown on the form.
5. **Given** the auth service is unreachable and the credentials are neither demo nor local, **When** the user submits, **Then** the message "Auth server unreachable. Use demo / demo for local Hub access, or start the Methodologist API on :9811." is shown.

*Test coverage*: No test exercises a sign-in against the auth service: token storage after a remote sign-in (scenario 3) and the sign-in error display (scenario 4) are untested. Related pieces are covered: the profile request by `packages/shell/src/auth/services/auth-api-client.test.ts` ("sends the bearer token and returns the JSON body") and the error-text fallbacks of FR-008, via sign-up only, by `auth-service.remote.test.ts`. Scenarios 1, 2 and 5 have no test.

---

### User Story 2 - Demo login without any backend (Priority: P1)

A user (e.g. during a demonstration or local Hub development) signs in with the demo account `demo` / `demo` without the auth service running. The sign-in form is prefilled with these values and shows them in an info box.

**Why this priority**: It is the default path presented on the sign-in screen and, apart from an offline sign-up (User Story 3), the only way in when the auth service is offline and no local account exists (packages/shell/src/auth/services/auth-service.ts:131-137).

**Independent Test**: With the auth service stopped, submit the prefilled form and verify the editor opens and the user chip shows "Demo User".

**Acceptance Scenarios**:

1. **Given** the sign-in screen, **When** it is first shown, **Then** username and password fields are prefilled with `demo` / `demo` and an info box displays the demo credentials.
2. **Given** username `demo` or `demo@local` (case-insensitive, trimmed) and password `demo`, **When** the user submits, **Then** a local session is created without calling the auth service, with user name "Demo User", email `demo@local`, marked verified.
3. **Given** an active demo session, **When** a refresh is due, **Then** the session is extended locally without network access.

*Test coverage*: Scenario 2 partially covered by `packages/shell/src/auth/services/auth-service.test.ts` ("accepts demo credentials without calling the auth API"): only plain `demo` is used; the `demo@local` alias, case-insensitivity, trimming, email and verified flag are not asserted, and the absence of auth-service requests is not asserted (no `fetch` spy). Scenario 3 by `auth-service.remote.test.ts` ("extends a demo session locally", "extends a demo session without a stored user").

---

### User Story 3 - Create an account, with offline fallback (Priority: P2)

A new user switches to "Sign up", enters username, email, first name, last name, password and confirmation. The account is registered at the auth service; if the service cannot be reached at all, the account is stored in the browser and the user is signed in locally.

**Why this priority**: Needed for personal identities (comments, resolution authorship, model knowledge), but the demo login already allows use of the app.

**Independent Test**: With the auth service offline, register a user, sign out, and sign in again with the same credentials.

**Acceptance Scenarios**:

1. **Given** the sign-up form, **When** any field is empty, **Then** the browser's native form validation blocks submission, because all six fields are marked required and the form does not disable native validation; **When** username, first name or last name contains only whitespace, **Then** "Please fill in all required fields." is shown (derived from code, not tested) (packages/shell/src/auth/view/components/SignUpPage.tsx:52-60, 135-209).
2. **Given** an email without `@`, **When** submitted, **Then** the browser's native email validation (`type="email"`) blocks submission; "Please enter a valid email address." is only a fallback check behind it (derived from code, not tested) (packages/shell/src/auth/view/components/SignUpPage.tsx:62-65, 150-159).
3. **Given** a password violating the policy, **When** submitted, **Then** the first failing rule is shown (min. 8 characters, lowercase, uppercase, digit, special character, in this order).
4. **Given** password and confirmation differ, **When** submitted, **Then** "Passwords do not match." is shown.
5. **Given** the auth service is unreachable (the request throws), **When** a valid form is submitted, **Then** the account is stored locally and the user is signed in; the app replaces the sign-up screen as soon as the user is set, so the returned message "Account created locally (auth server offline). You are now signed in." is not visible (derived from code, not tested) [NEEDS CLARIFICATION: should this message be shown after the switch, e.g. as a notification?] (packages/shell/src/auth/services/auth-service.ts:131-137, packages/shell/src/auth/context/AuthContext.tsx:173-176, packages/shell/src/auth/view/components/RequireAuth.tsx:33-37, packages/shell/src/auth/view/components/SignUpPage.tsx:89-92).
6. **Given** a locally stored account with the same username or email (case-insensitive), **When** registering offline, **Then** "Username is already used…" or "Email is already used…" is shown.
7. **Given** the auth service reports a taken username/email or HTTP 409, **When** submitted, **Then** the corresponding friendly message is shown ("Username is already used. Please choose another username.", "Email is already used. Please use another email or sign in.", "This username or email is already registered. Please sign in instead.").
8. **Given** the auth service accepts the registration, **When** the response contains tokens, **Then** they are stored; otherwise the service signs in with the new credentials. Unless a user is already cached, the client then signs in once more with the new credentials, so one login request follows a response with tokens and two follow a response without (derived from code, not tested) (packages/shell/src/auth/services/auth-service.ts:166-172, packages/shell/src/auth/context/AuthContext.tsx:169-181).

*Test coverage*: Scenario 5 partially covered by `auth-service.test.ts` ("registers and signs in a local user when auth API is offline": local registration, local session and local re-sign-in; the message is not asserted, and the test does not stub `fetch` but relies on the sign-up request failing in the test environment). Scenario 8: the tokens-returned branch by `auth-service.remote.test.ts` ("stores returned tokens on success"); the branch without tokens and the follow-up login are untested. Scenario 7 by `auth-service.remote.test.ts` (13 table cases: 7 cover a taken username/email or HTTP 409, 6 cover the error-text fallbacks of FR-008). Scenario 3 messages by `password-validation.test.ts` (each case breaks exactly one rule, so the rule order is untested). Scenario 6 by `local-user-registry.test.ts` ("rejects a taken username or email": registry function only, not through sign-up; case-insensitive duplicate detection untested). Form validation (1, 2, 4) is untested.

---

### User Story 4 - Stay signed in and sign out (Priority: P2)

A signed-in user who reloads the page stays signed in while a token is still valid; the access token is refreshed in the background shortly before expiry. The user can sign out from both the editor and the Hub.

**Why this priority**: Convenience and session hygiene; the app works without it but users would need to re-login on every reload.

**Independent Test**: Sign in, reload the page, verify the editor is shown directly; click "Sign out" and verify the sign-in screen appears.

**Acceptance Scenarios**:

1. **Given** a stored access or refresh token that has not expired, **When** the app loads, **Then** the stored user is restored (or fetched from the auth service, or derived from the token) and the gate is passed.
2. **Given** an access token expiring in less than 5 minutes, **When** the check runs (once when the session becomes active, then every 60 s), **Then** a refresh is requested (packages/shell/src/auth/hooks/useTokenRefresh.ts:14-45).
3. **Given** the refresh token has expired or the refresh request fails, **When** refreshing, **Then** the session is cleared and the user is signed out.
4. **Given** a signed-in user, **When** they click "Sign out" in the editor or Hub top bar, **Then** all `auth.*` session keys including the cached user are cleared and the sign-in screen is shown; per-user profile tokens, local accounts and the editor's own browser-storage entries are kept (see FR-021).

*Test coverage*: Scenario 3 and refresh paths covered by `auth-service.remote.test.ts` ("signs out when the refresh token has expired", "signs out when the auth server rejects the refresh", "stores tokens returned by the auth server"); scenario 4 storage behaviour by `auth-service.test.ts` ("clears session on signOut"). Restore-on-reload (1) and interval refresh (2) are untested.

---

### Edge Cases

- A user whose entered username or email and password match a locally registered account is authenticated locally, even if an auth-service account with the same name exists; the auth service is then not contacted. With a different password the auth service is asked (`auth-service.ts:45-50`, `local-user-registry.ts:28-34`).
- Sign-up falls back to local registration on any network-level failure (fetch throws), but not on HTTP errors (`auth-service.ts:131-137`).
- When no user is cached, the profile request fails and the access token is not a JWT, the user identity is derived from the entered username (email if it contains `@`, display name := part before `@`); on session restore the fallback username is the literal `user` (`AuthContext.tsx:9-29, 59-74, 144-161`).
- When no user is cached and the user profile endpoint fails after a successful login, the user is built from JWT claims (`preferred_username`, `email`, `name`, `given_name`, `family_name`, `email_verified`, `scope`) with a timestamp as id (`AuthContext.tsx:144-166`, `jwt-parser.ts:33-44`).
- A request to the auth service returning 401 is retried once after a token refresh; if refresh yields no token, "Session expired" is thrown (`auth-api-client.ts:39-46`).
- The error-boundary action "Clear caches and reload" clears the whole `localStorage`, including locally registered accounts and profile tokens (`ErrorBoundary.tsx:37-40`).
- Sign-up success via the auth service without tokens triggers a sign-in inside the service and, if no user is cached, a second sign-in from the context, i.e. two login requests; when the response contains tokens, one login request from the context still follows (see User Story 3, scenario 8) (`auth-service.ts:167-172`, `AuthContext.tsx:173-181`).
- A session that ends by expiry rather than by sign-out leaves the cached user (`auth.user`) in browser storage, because session restore returns early without clearing it. A later sign-in or sign-up through the auth service does not overwrite the cached user, so the new session adopts the previous user's identity and no profile request is made; feature 007 then syncs that identity's profile with the profile token stored for it (derived from code, not tested) [NEEDS CLARIFICATION: defect? A new sign-in would be expected to clear or replace the cached user] (`auth-service.ts:50-69`, `AuthContext.tsx:81-83, 121-125, 173-177`, `token-storage.ts:40-47`).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST block access to the editor and the Inconsistency Hub until the user is authenticated, showing a loading indicator while the session is being restored (packages/shell/src/auth/view/components/RequireAuth.tsx:13-38, src/app/App.tsx:27-43).
- **FR-002**: System MUST show a sign-in form with "Username or email" and "Password" fields and reject empty input with "Please enter username and password." (packages/shell/src/auth/view/components/SignInPage.tsx:33-50, 103-128).
- **FR-003**: System MUST prefill the sign-in form with the demo credentials and display them in an info box (packages/shell/src/auth/view/components/SignInPage.tsx:28-29, 85-94).
- **FR-004**: System MUST accept `demo` or `demo@local` (trimmed, case-insensitive) with password `demo` as demo credentials and create a local session without contacting the auth service (packages/shell/src/auth/demo-credentials.ts:8-13, packages/shell/src/auth/services/auth-service.ts:41-43, 73-95).
- **FR-005**: System MUST check locally registered accounts (username or email, case-insensitive, exact password) before contacting the auth service (packages/shell/src/auth/services/auth-service.ts:45-48, packages/shell/src/auth/utils/local-user-registry.ts:24-35).
- **FR-006**: System MUST otherwise authenticate against the external auth service and store the returned tokens and their absolute expiry times (packages/shell/src/auth/services/auth-service.ts:50-70, packages/shell/src/auth/utils/token-storage.ts:25-38).
- **FR-007**: System MUST show a dedicated message when the auth service is unreachable during sign-in (packages/shell/src/auth/services/auth-service.ts:57-61).
- **FR-008**: System MUST display auth-service error messages on sign-in and on sign-up (unless mapped by FR-015), preferring JSON `message`, then `error`, then raw text, then HTTP status text, then "Request failed" (packages/shell/src/auth/services/auth-service.ts:14-29, 63-64, 139-163). The profile request instead reports the raw body or "Request failed (<status>)" (packages/shell/src/auth/services/auth-api-client.ts:48-51), and refresh failures are only logged before sign-out (packages/shell/src/auth/services/auth-service.ts:226-236).
- **FR-009**: System MUST resolve the signed-in user in this order: (1) a user already cached in browser storage (set by demo and local sessions, or left over from an earlier session, see Edge Cases); (2) the auth-service profile (`GET /api/v1/users`), mapped as id := profile id, username := local part of the email (else the entered username), display name := "first last", else email, else the entered username, email-verified := `emailVerified` or `verified`; (3) the JWT claims of the access token, with a timestamp as id; (4) the entered username. On session restore, step (4) uses the literal username `user` (packages/shell/src/auth/context/AuthContext.tsx:9-42, 59-74, 85-97, 121-166, packages/shell/src/auth/services/auth-api-client.ts:56-58).
- **FR-010**: Users MUST be able to switch between sign-in and sign-up screens (packages/shell/src/auth/view/components/AuthPage.tsx:14-22).
- **FR-011**: System MUST validate the sign-up form. All six fields are marked required and the email field is an email input, so empty fields and syntactically invalid emails are rejected by the browser's native form validation (derived from code, not tested); the form's own checks then reject, in this order, a whitespace-only username/email/first/last name ("Please fill in all required fields."), an email without `@`, a password violating the policy (FR-012), and a mismatching confirmation (packages/shell/src/auth/view/components/SignUpPage.tsx:49-76, 135-209).
- **FR-012**: System MUST enforce before submission a password policy of at least 8 characters with at least one lowercase letter, uppercase letter, decimal digit and one character that is neither letter, digit nor whitespace, and the form shows the first violated rule in this order; the hint text below the field additionally treats passwords longer than 256 characters as invalid [NEEDS CLARIFICATION: the 256-character upper bound is enforced by `isPasswordValid` (helper text only) but not by `passwordValidationMessage`, which gates submission — passwords longer than 256 can be submitted] (packages/shell/src/auth/utils/password-validation.ts:1-30, packages/shell/src/auth/view/components/SignUpPage.tsx:67-71, 189-193).
- **FR-013**: System MUST register new accounts at the auth service with role type `user` (packages/shell/src/auth/view/components/SignUpPage.tsx:22-29, packages/shell/src/auth/services/auth-service.ts:123-130).
- **FR-014**: System MUST, when the auth service cannot be reached during sign-up, store the account (including the password) in browser storage, reject duplicate username/email, and sign the user in locally [NEEDS CLARIFICATION: is a browser-local account store with plaintext passwords an accepted product behaviour or a development stopgap?] (packages/shell/src/auth/services/auth-service.ts:131-137, packages/shell/src/auth/utils/local-user-registry.ts:37-55).
- **FR-015**: System MUST map auth-service sign-up errors mentioning an already used/existing username or email, and HTTP 409, to friendly messages (packages/shell/src/auth/services/auth-service.ts:139-164).
- **FR-016**: System MUST give demo and local sessions an access lifetime of 8 h and a refresh lifetime of 24 h; every local refresh issues a fresh 8 h / 24 h pair, so these sessions slide and do not expire while the app is open (derived from code, not tested) [NEEDS CLARIFICATION: is an indefinitely sliding demo/local session intended?] (packages/shell/src/auth/services/auth-service.ts:77-78, 101-102, 190-213, packages/shell/src/auth/hooks/useTokenRefresh.ts:27-30).
- **FR-017**: System MUST treat a session as authenticated while either the access token or the refresh token is unexpired (packages/shell/src/auth/services/auth-service.ts:249-259).
- **FR-018**: System MUST check when the session becomes active and then every 60 s whether the access token expires within 5 minutes and refresh it; demo and local sessions are re-issued locally, other sessions via the auth service (packages/shell/src/auth/hooks/useTokenRefresh.ts:4-5, 14-45, packages/shell/src/auth/services/auth-service.ts:177-238).
- **FR-019**: System MUST sign the user out when the refresh token has expired, the auth-service refresh request fails (network error or non-2xx status), or a local session has no cached user. A missing refresh token or refresh expiry makes the periodic refresh a no-op without sign-out; only the token check before auth-service requests signs out in that case (packages/shell/src/auth/services/auth-service.ts:181-188, 199-204, 226-237, 270-274). The context's sign-out-on-error refresh wrapper has no caller (packages/shell/src/auth/context/AuthContext.tsx:192-200).
- **FR-020**: System MUST retry an authenticated auth-service request once after refreshing on HTTP 401 (packages/shell/src/auth/services/auth-api-client.ts:20-54).
- **FR-021**: Users MUST be able to sign out from the editor and the Hub; sign-out clears all `auth.*` session keys including the cached user and notifies listeners via the `auth:signout` event. It keeps per-user profile tokens, the local account list (`auth.local-users`) and the editor's own browser-storage entries (e.g. selected resource, cached view configuration), which remain available to the next user of the same browser (derived from code, not tested) [NEEDS CLARIFICATION: should sign-out also clear editor state?] (packages/shell/src/auth/services/auth-service.ts:240-247, packages/shell/src/auth/utils/token-storage.ts:3-15, 40-47, platforms/editor/src/view/components/editor/ModelManagerPage.tsx:109, packages/shell/src/layout/ShellLayout.tsx:58-65, platforms/editor/src/view/hooks/useViewConfigCache.ts:19-22).
- **FR-022**: System MUST show the signed-in user's display name (name, else username, else email) in the top bar of editor and Hub (packages/shell/src/layout/ShellLayout.tsx:52-54).
- **FR-023**: *Withdrawn as a requirement* (2026-11-24): it stated what is not implemented; the content moved to Assumptions (out of scope: email verification / OTP, forgot-password, Keycloak admin redirect).
- **FR-024**: *Withdrawn as a requirement* (2026-11-24): it stated a missing capability; the content (no `Authorization` header on Vitruvius requests) moved to Assumptions.

### Key Entities

- **Session tokens**: access token, refresh token, lifetimes, token type, session state, scope, not-before policy, absolute access/refresh expiry; stored in browser storage under `auth.*` keys.
- **Authenticated user**: id, username, email, display name, given/family name, email-verified flag, scope; cached in browser storage (`auth.user`).
- **Local account**: username, email, password, first name, last name, role type; list stored in browser storage (`auth.local-users`).
- **Demo account**: fixed credentials `demo` / `demo` (alias `demo@local`).

## Backend Interface (as used)

Base URL: `VITE_AUTH_API_BASE_URL` (default `http://localhost:9811`, no `/api` suffix) (packages/shell/src/base.ts:32).

| Method | Path | Request | Response | Source |
|---|---|---|---|---|
| POST | `/api/v1/users/login` | JSON `{username, password}` | `AuthTokenResponse {access_token, refresh_token, expires_in, refresh_expires_in, token_type, session_state, scope, not-before-policy}` | packages/shell/src/auth/services/auth-service.ts:52-56, 67 |
| POST | `/api/v1/users/sign-up` | JSON `{username, email, password, firstName, lastName, roleType}` | `SignUpResponse {data?, message?, access_token?, …}`; errors as JSON `{message}`/`{error}` or text, 409 on conflict | packages/shell/src/auth/services/auth-service.ts:126-130, 166 |
| POST | `/api/v1/users/access-token/by-refresh-token` | JSON `{refreshToken}` | `AuthTokenResponse` | packages/shell/src/auth/services/auth-service.ts:216-230 |
| GET | `/api/v1/users` | header `Authorization: Bearer <access>` | `{data: {id: number, email, firstName, lastName, emailVerified?, verified?}, message}` | packages/shell/src/auth/services/auth-api-client.ts:56-58 |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Demo sign-in succeeds without any request to the auth service (packages/shell/src/auth/services/auth-service.ts:41-43; `auth-service.test.ts` checks the resulting demo session but does not assert the absence of requests).
- **SC-002**: Access tokens are refreshed when less than 5 minutes remain, checked when the session becomes active and then every 60 seconds (packages/shell/src/auth/hooks/useTokenRefresh.ts:4-5, 33-45).
- **SC-003**: Demo/local sessions are issued with 8 h (access) / 24 h (refresh) lifetimes, renewed in full on every refresh (packages/shell/src/auth/services/auth-service.ts:77-78, 101-102, 190-213).
- **SC-004**: Before submission, passwords shorter than 8 characters or lacking a lowercase letter, uppercase letter, decimal digit or special character are rejected with the first violated rule (packages/shell/src/auth/utils/password-validation.ts:13-30, packages/shell/src/auth/view/components/SignUpPage.tsx:67-71; `password-validation.test.ts`, one rule per case); the 256-character limit only affects the hint text (see FR-012; tested for `isPasswordValid` with 257 characters, `password-validation.test.ts:14-17`).
- **SC-005**: All 13 sign-up error cases in the test table map to the expected messages: 7 conflict mappings (FR-015) and 6 error-text fallbacks (FR-008) (`auth-service.remote.test.ts:64-121`).
- **SC-006**: DRAFT – proposed target: a returning user with a valid session reaches the editor without seeing the sign-in form in 100 % of reloads.
- **SC-007**: DRAFT – proposed target: a new user completes sign-up in under 2 minutes.

## Assumptions

- The external "Methodologist" auth service (Keycloak-style token responses) is the intended identity provider; according to a code comment the demo account is a fallback for Hub development while the auth service is offline (packages/shell/src/auth/demo-credentials.ts:1-4). Whether local accounts are a product feature or a development stopgap is open (see FR-014).
- Users run the app in a single browser; local accounts and sessions are not shared across browsers or devices.
- Server-side authorization on the Vitruvius server is out of scope of this frontend as built: the session obtained here is not forwarded, and no Vitruvius request carries an `Authorization` header [NEEDS CLARIFICATION: is server-side authorization intended? Currently the gate is client-side only] ((08b90a7: src/modules/model-editor/infra/vitruvius-client-impl.ts:13-28; removed by #86), packages/shell/src/users/api/user-api.ts:21-26; formerly FR-024).
- Out of scope as built: email verification / OTP, forgot-password and Keycloak admin redirect are not implemented [NEEDS CLARIFICATION: `packages/shell/src/auth/future/otp/.gitkeep.ts` lists "sign-up UI + AuthService.signUp" as not implemented, yet both exist; `future/signup` is an empty placeholder. Which of these are planned scope?] (packages/shell/src/auth/future/otp/.gitkeep.ts:1-10, packages/shell/src/auth/future/signup/.gitkeep.ts:1-4; formerly FR-023).
