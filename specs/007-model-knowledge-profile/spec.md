# Feature Specification: Model Knowledge Profile and "Relevant to me" Filtering

**Feature Branch**: `007-model-knowledge-profile` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: corrected the meaning of "Relevant to me" (the server reports all packages of the VSUM's provider, not source and target), the profile-token edge case, the dialog and save scenarios, the success criteria and the username-uniqueness assumption; added the profile identity key (FR-010), server error responses and lockout consequences, and withdrew FR-009 as a requirement.

> **Updated 2026-12-01** to frontend main f6949ec and PR #5: knowledge and catalog are now reset whenever the signed-in username changes, and PR #5 would use the unused user directory for comment tagging.

> **Re-pinned 2026-12-14** to frontend develop 35bcb75: code citations name the package paths of spec 007; claims are not re-checked; citations of removed or changed code keep their commit.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Declare which metamodels I know (Priority: P1)

A signed-in user opens "Model knowledge" from the editor or Hub top bar and ticks the metamodels they are familiar with (e.g. Amalthea, Ascet). The choice is stored in their user profile on the Vitruvius server.

**Why this priority**: It is the input for routing inconsistencies to people who can resolve them.

**Independent Test**: Open "Model knowledge", tick a metamodel, click "Save", verify "Model knowledge saved"; reload and verify the tick is still set.

**Acceptance Scenarios**:

1. **Given** a user signs in (or a session is restored), **Then** the client attempts to register/update the user's profile on the server (username, display name, email) and then loads the catalog of selectable metamodels; the stored metamodel knowledge comes from the sync response (packages/shell/src/users/context/ModelKnowledgeContext.tsx:68-105). (For an existing non-demo username the server rejects the sync with 401 when this browser does not hold the matching profile token; the known-metamodel list then stays empty, see Edge Cases; backend spec 007 FR-004, backend `modules/users/usecases/UserProfileUseCases.java:59-66`.)
2. **Given** the dialog opens, **Then** the stored selection is pre-ticked, and it is re-applied (discarding unsaved ticks) whenever the stored list changes while the dialog is open (derived from code, not tested); while the catalog is loading and still empty, "Loading metamodels…" is shown (packages/shell/src/users/view/ModelKnowledgeDialog.tsx:44-48, 79-84).
3. **Given** the catalog fails to load, **Then** "Could not load metamodels." and a "Retry" button are shown.
4. **Given** an empty catalog, **Then** "No metamodels are available." is shown and "Save" is disabled.
5. **Given** any selection (there is no unchanged-selection check), **When** "Save" is clicked, **Then** the selection is stored on the server, the known list is replaced by the server's canonical, sorted list, the notification "Model knowledge saved" is shown and the dialog closes; on error the server's response text (or "Request failed (<status>)") is shown as an error notification and the dialog stays open (packages/shell/src/users/view/ModelKnowledgeDialog.tsx:56-67, 122-128, packages/shell/src/users/context/ModelKnowledgeContext.tsx:107-116, (08b90a7: src/modules/users/api/user-api.ts:28-31; changed by #86)).
6. **Given** a save is in progress, **Then** the dialog cannot be closed (backdrop and Escape are ignored) and "Cancel" and "Save" are disabled; the checkboxes and, if shown, the "Retry" button stay enabled (packages/shell/src/users/view/ModelKnowledgeDialog.tsx:72, 90-96, 108-111, 119-128).

*Test coverage*: Session sync request behaviour covered by `packages/shell/src/users/api/user-api.test.ts` (token persisted only on request, abort signal forwarded). Since main f6949ec, `packages/shell/src/users/context/ModelKnowledgeContext.test.tsx` covers the provider's reset when another user signs in and on sign-out; the dialog and the sync/save wiring are untested.

---

### User Story 2 - Show only inconsistencies I can judge (Priority: P2)

In the Hub, the user enables "Relevant to me" to see only inconsistencies whose involved metamodels, as supplied by the server, include one they know. The server fills `involvedMetamodels` with all metamodel packages of the inconsistency's VSUM provider, not with the source and target of the individual inconsistency; the dialog text and a code comment describe the filter as "source or target" [NEEDS CLARIFICATION: is per-VSUM granularity intended, or should the server report each inconsistency's source and target?] (backend `modules/vsums/usecases/InconsistencyUseCases.java:394-401`, backend `modules/users/model/services/KnowledgeMetamodelCatalog.java:47-55`, packages/shell/src/users/view/ModelKnowledgeDialog.tsx:76-77, platforms/hub/src/helpers/relevant-to-user.ts:1-3).

**Why this priority**: Reduces noise for users in multi-model projects; the Hub is usable without it.

**Independent Test**: Declare knowledge of "amalthea", enable "Relevant to me", verify only items involving Amalthea (or with unknown involvement) remain.

**Acceptance Scenarios**:

1. **Given** the user knows at least one metamodel, **When** "Relevant to me" is on, **Then** items are shown whose involved metamodels include a known one (case-insensitive).
2. **Given** an item without involved-metamodel information, **Then** it stays visible.
3. **Given** the user knows no metamodel, **When** "Relevant to me" is on, **Then** all items stay visible and the hint "No model knowledge selected, so every inconsistency is shown." is displayed (platforms/hub/src/view/components/InconsistencyHubPage.tsx:509-517).
4. **Given** the Hub opens, **Then** "Relevant to me" is off; toggling it clears the selected item, it is combined (AND) with the status and model filters, and it is not persisted (derived from code, not tested) (platforms/hub/src/view/components/InconsistencyHubPage.tsx:152, 345-355, 497-507).

*Test coverage*: Rules 1–3 of the helper covered by `platforms/hub/src/helpers/relevant-to-user.test.ts` (rule 2 only for an empty list, not for a missing one); the hint, the toggle and the Hub filter wiring are untested.

---

### Edge Cases

- Profile ownership is proven by a per-user "profile token" returned by the server at session sync and kept in browser storage across sign-outs; it is sent as a header on profile requests (packages/shell/src/users/api/user-api.ts:28-37, packages/shell/src/auth/utils/token-storage.ts:17-19, 40-55).
- If profile sync fails, the error is only logged; the catalog is still loaded and the known-metamodel list stays empty, so "Relevant to me" shows every item. A later save then fails with the server's text, e.g. "Profile token is required" (401) or "User not found: <name>" (404) if the profile was never created (derived from code, not tested) (packages/shell/src/users/context/ModelKnowledgeContext.tsx:77-98, packages/shell/src/users/view/ModelKnowledgeDialog.tsx:56-67, backend `modules/users/usecases/UserProfileUseCases.java:152-159`).
- Saving without a signed-in user fails with "Sign in before choosing metamodels." (packages/shell/src/users/context/ModelKnowledgeContext.tsx:107-116); as built this is unreachable, because the provider is rendered only while a user is signed in (src/app/App.tsx:29-33, packages/shell/src/auth/context/AuthContext.tsx:205).
- The profile token is only persisted if the server returns one (packages/shell/src/users/api/user-api.ts:33-37, packages/shell/src/users/context/ModelKnowledgeContext.tsx:89). For an existing username, the server rejects a session sync without a *matching* `X-Profile-Token` (missing or wrong) with 401 "Profile token is required" (first browser wins). For `demo` it instead issues a new token, which invalidates the token stored in any other browser: there the last browser to sync wins, and an earlier browser's save fails with 401 until its next session sync (next sign-in or reload) (derived from code, not tested) [NEEDS CLARIFICATION: is lockout in a new browser intended, and is the demo token hand-over acceptable?] *(Cross-checked 2026-11-23 against backend 06856f2; corrected 2026-11-24.)* (backend `modules/users/usecases/UserProfileUseCases.java:59-66, 157-159`; backend spec 007 FR-004).
- The client has no way to obtain a new profile token for an existing non-demo profile: once the stored token is lost (another browser, cleared storage, or the error-boundary action "Clear caches and reload", which clears `localStorage`), the profile can no longer be synced, read or changed from this client (derived from code, not tested) [NEEDS CLARIFICATION: is a token-recovery path needed?] (packages/shell/src/ErrorBoundary.tsx:37-40, packages/shell/src/auth/utils/token-storage.ts:49-55, backend `modules/users/usecases/UserProfileUseCases.java:59-66, 157-159`).
- Profile requests use their own HTTP helper and do not produce the global error notification used for other server calls (packages/shell/src/users/api/user-api.ts:21-23).
- Profile endpoints identify the user by the client-supplied username and authenticate it only by the profile token (`X-Profile-Token`); the auth session (feature 001) is not sent [NEEDS CLARIFICATION: intended trust model for user profiles] (packages/shell/src/users/api/user-api.ts:28-31, 39-90).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST, whenever the signed-in user changes (including session restore), sync a user profile on the server with username (see FR-010), display name (name or username) and email, sending the stored profile token if present (packages/shell/src/users/context/ModelKnowledgeContext.tsx:68-105, packages/shell/src/users/api/user-api.ts:39-57).
- **FR-002**: System MUST store the profile token returned by the server per username in browser storage (packages/shell/src/users/api/user-api.ts:33-37, packages/shell/src/auth/utils/token-storage.ts:49-55).
- **FR-003**: System MUST load the catalog of selectable metamodels (name, label) and expose loading and error states with retry (packages/shell/src/users/context/ModelKnowledgeContext.tsx:37-57, packages/shell/src/users/view/ModelKnowledgeDialog.tsx:79-102).
- **FR-004**: Users MUST be able to open the "Model knowledge" dialog from the editor and the Hub (packages/shell/src/layout/ShellLayout.tsx:55-57).
- **FR-005**: Users MUST be able to tick/untick catalog metamodels and save the selection to their profile (packages/shell/src/users/view/ModelKnowledgeDialog.tsx:44-67, 103-131, packages/shell/src/users/context/ModelKnowledgeContext.tsx:107-116, packages/shell/src/users/api/user-api.ts:81-90).
- **FR-006**: System MUST disable "Save" while saving or while the catalog is empty and prevent closing during save (packages/shell/src/users/view/ModelKnowledgeDialog.tsx:72, 119-130).
- **FR-007**: System MUST discard knowledge, catalog and catalog error whenever the signed-in username changes, and when no user is signed in, so a newly signed-in user never sees the previous user's metamodels (for example in "Relevant to me") while their own profile loads (since f6949ec: packages/shell/src/users/context/ModelKnowledgeContext.tsx:32, 59-66). On sign-out the provider also unmounts, because it is rendered only behind the sign-in gate (src/app/App.tsx:29-33, packages/shell/src/auth/view/components/RequireAuth.tsx:33-35). At 08b90a7 the reset ran only for a missing user, and that branch was unreachable. Which paths change the username while the provider stays mounted (e.g. session restore with the literal `user`, FR-010) was not verified.
- **FR-008**: System MUST consider an inconsistency relevant if the user has no knowledge, the item lists no involved metamodels, or any involved metamodel matches a known one case-insensitively (platforms/hub/src/helpers/relevant-to-user.ts:5-16, platforms/hub/src/view/components/InconsistencyHubPage.tsx:345-355).
- **FR-009**: *Withdrawn as a requirement* (2026-11-24): it described an unused client operation; the content moved to Assumptions.
- **FR-010**: System MUST identify the profile by the signed-in user's username as resolved by feature 001 (FR-009): the local part of the email address for auth-service users (else the entered name), `preferred_username` in the JWT fallback, the literal `user` on session restore when neither a cached user, the profile nor a JWT is available, the entered name for demo (`demo@local` → `demo`), and the registered username for local accounts; the server matches usernames case-insensitively (packages/shell/src/auth/context/AuthContext.tsx:64, 72, 131, 152, packages/shell/src/auth/services/auth-service.ts:87, 111, backend `modules/users/usecases/UserProfileUseCases.java:51`) [NEEDS CLARIFICATION: two auth-service users with the same email local part (e.g. `ada@kit.edu`, `ada@example.org`) share one profile; one person can map to different profiles depending on whether the profile request succeeded; local sign-up does not reserve `demo` or names used at the auth service (packages/shell/src/auth/utils/local-user-registry.ts:37-55). Which identity key is intended?].

### Key Entities

- **User profile**: id, username, display name, email, created/last-login timestamps, known metamodels (names), profile token.
- **Knowledge metamodel**: name (identifier) and label (display text).
- **Profile token**: per-username secret kept in browser storage, sent as `X-Profile-Token`.

## Backend Interface (as used)

Base URL: `VITRUVIUS_SERVER_BASE_URL` (see feature 002). Requests send `Content-Type: application/json`; no `Authorization` header. Server errors are plain-text bodies (the exception reason), which the client shows verbatim (backend `config/GlobalExceptionHandler.java:29-34`, packages/shell/src/users/api/user-api.ts:21-26, packages/api-client/src/api-error.ts:34-43). Paths prefixed `backend` are relative to `Vitruv-DevWebHub-Backend/remote/src/main/java/tools/vitruv/framework/remote/` at commit 06856f2.

| Method | Path | Request | Response | Errors (server) | Source |
|---|---|---|---|---|---|
| POST | `/v1/users/session` | header `X-Profile-Token` (if stored); JSON `{username, displayName, email|null}` | `UserProfile {id, username, displayName?, email?, createdAt?, lastLoginAt?, metamodels: string[], profileToken?}`; `profileToken` is set on creation, on a demo re-issue, or echoed when the presented token matches | 400 `Username is required`; 401 `Profile token is required` (existing non-demo username without matching token) | packages/shell/src/users/api/user-api.ts:39-57; backend `modules/users/usecases/UserProfileUseCases.java:48-66, 188-193` |
| GET | `/v1/users/knowledge-metamodels` | – | `KnowledgeMetamodel[] {name, label}` (lower-case Ecore package names, capitalised labels) | – | packages/shell/src/users/api/user-api.ts:73-79; backend `modules/users/model/services/KnowledgeMetamodelCatalog.java:72-105` |
| PUT | `/v1/users/{username}/metamodels` | header `X-Profile-Token` (if stored); JSON `{metamodels: string[]}` | `UserProfile` (metamodels canonical lower-case, de-duplicated, sorted) | 400 `Unknown metamodel: <name>`; 401 `Profile token is required`; 404 `User not found: <name>` | packages/shell/src/users/api/user-api.ts:81-90; backend `modules/users/usecases/UserProfileUseCases.java:112-159, 225` |
| GET | `/v1/users/{username}` | header `X-Profile-Token` (if stored) | `UserProfile` — **unused** | 401; 404 | packages/shell/src/users/api/user-api.ts:59-65; backend `modules/users/usecases/UserProfileUseCases.java:105-109` |
| GET | `/v1/users` | – (no token) | `UserProfile[]` directory: id, username, display name and timestamps; email and token null, metamodels empty — **not called on main f6949ec**; proposed in open PR #5 for comment tagging (FE-005 User Story 5) | – | PR #5: packages/shell/src/users/api/user-api.ts:68-71; backend main fa9c47f `modules/users/usecases/UserProfileUseCases.java:111-117, 228-238` |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With no known metamodels, the "Relevant to me" filter hides zero items (platforms/hub/src/helpers/relevant-to-user.ts:9-11; `relevant-to-user.test.ts`).
- **SC-002**: After a session sync that returns a token, the token is stored for that username and sent with later profile requests (packages/shell/src/users/context/ModelKnowledgeContext.tsx:89, packages/shell/src/users/api/user-api.ts:28-37); `user-api.test.ts` covers that the sync request itself does not store the token and that the explicit store call does; the wiring in the provider is untested.
- **SC-003**: DRAFT – proposed target: a user sets their model knowledge in under 30 seconds.
- **SC-004**: DRAFT – proposed target: with "Relevant to me" enabled, no item whose involved metamodels include a known one is hidden (zero false negatives); items without involvement information stay visible.

## Assumptions

- The server provides `involvedMetamodels` for each inconsistency, filled with all package names of the VSUM's provider rather than the inconsistency's source and target (see User Story 2), and the knowledge catalog as lower-case Ecore package names with capitalised labels (backend `modules/vsums/usecases/InconsistencyUseCases.java:394-401`, backend `modules/users/model/services/KnowledgeMetamodelCatalog.java:72-105`).
- Profile identity relies on usernames being unique across auth sources (demo, local, auth service); this is not enforced and not guaranteed by the username derivation (see FR-010).
- Out of scope as built: the client contains an unused "get user profile" operation (`GET /v1/users/{username}`) [Decided 2026-12-01: kept, restricted to the own profile (joint 001 FR-024).] (packages/shell/src/users/api/user-api.ts:59-65; formerly FR-009).
- Open PR #5 (head c39ba71, not on main) would use the knowledge profile for comment tagging: a metamodel tag reaches every user who knows that metamodel, and the knowledge catalog supplies the metamodel suggestions (see FE-005 User Story 5). [Decided 2026-12-01: user autocomplete uses a signed-in name search `GET /api/v1/users?query=…` (at most 10 matches, username and display name) instead of the full user list, and `GET /api/v1/users/{username}` stays restricted to the own profile (joint 001 FR-024)] — PR differs: it loads the full `GET /v1/users` directory without a token.
