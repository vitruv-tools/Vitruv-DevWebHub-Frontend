# Feature Specification: Async Change Propagation with Interaction Dialogs and Parking

**Feature Branch**: `004-async-change-propagation` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: corrected the park-failure behaviour, the parking semantics, polling timing and the top-bar blocking claim, added the backend's open-inconsistency lock, request error handling and dialog details, and narrowed overstated test-coverage claims.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Send local changes and receive the propagated model (Priority: P1)

After editing, the user clicks "Update". The full local model of the view is sent to the server, which runs consistency-preserving change propagation as a background task. While it runs, the editor content below the top bar is covered by a progress overlay with a status text (the top bar stays usable, see Edge Cases). When the task completes, the view shows the propagated model returned by the server.

**Why this priority**: This is how edits reach the VSUM and how dependent models are kept consistent; without it edits are lost.

**Independent Test**: On a VSUM without an open inconsistency, change an attribute, click "Update", verify the overlay appears and, after completion, the tree shows the server's result and "Update" is disabled again.

**Acceptance Scenarios**:

1. **Given** no local changes or a running propagation, **Then** the "Update" button is disabled.
2. **Given** local changes, **When** the user clicks "Update", **Then** the overlay shows "Starting propagation…" and the model is sent to start a propagation task.
3. **Given** a running task, **When** its status is polled, **Then** the overlay shows "Propagating changes… (`<state>`)".
4. **Given** the task completes with a result, **Then** the result is shown as the new view content and the view is marked unchanged.
5. **Given** the task completes without a result, **Then** the error "Propagation completed without a result" is shown.
6. **Given** the task fails, **Then** the server's error text (or "Change propagation failed") is shown as an error notification.
7. **Given** the task neither completes nor fails within the polling budget, **Then** "Propagation timed out while waiting for completion" is shown.
8. **Given** the result is an empty resource list, **Then** the page is reloaded (workaround; the view is reopened from the remembered configuration).
9. **Given** the VSUM already has an open inconsistency, **When** the user clicks "Update", **Then** the server refuses to start a task (HTTP 409 "VSUM has an open inconsistency; resolve it in the hub before applying new updates") and that text is shown as an error notification; the view stays marked as changed (backend modules/vsums/async/AsyncPropagationService.java:57-61, src/modules/model-editor/infra/vitruvius-client-impl.ts:17-26, src/modules/model-editor/view/hooks/useViewLogic.ts:75-98).

*Test coverage*: `src/modules/model-editor/view/hooks/useAsyncPropagation.test.ts` ("polls until WAITING_USER_INTERACTION, submits response, then completes") covers the request body of scenario 2 and the resource set returned by the hook in scenario 4; the status texts of scenarios 2–3 and the view replacement and changed flag of scenario 4 (in `useViewLogic.ts`) are not asserted. Scenarios 5–9 untested.

---

### User Story 2 - Answer questions raised during propagation (Priority: P1)

Consistency rules may need a decision from the user (confirm, choose one or several options, enter text, acknowledge a notification). The propagation pauses, a dialog "Propagation requires your input" shows the question, and the answer is sent back so propagation continues.

**Why this priority**: Many consistency rules are interactive; without dialogs those propagations cannot finish.

**Independent Test**: Trigger a change that causes a confirmation prompt, answer "Yes", verify the overlay resumes and the propagation completes.

**Acceptance Scenarios**:

1. **Given** the task waits for a confirmation, **Then** the dialog shows the message with "No" and "Yes" (default focus) buttons.
2. **Given** a single-choice question, **Then** options are shown as radio buttons with the first preselected and a "Submit" button.
3. **Given** a multiple-choice question, **Then** options are shown as checkboxes labelled "`<index>: <option>`" (0-based) and the submitted indices are sorted ascending; "Submit" is also possible with no box checked, which sends an empty list (src/modules/model-editor/view/components/management/UserInteractionModal.tsx:80, 100-101, 108-114, 172).
4. **Given** a free-text question, **Then** a text field "Your answer" is shown and an empty text can be submitted; if the server rejected the previous answer, its validation message is displayed on the field and the user can retry; the typed text is cleared whenever the question's class, message or validation message changes, because the form is re-created for each (src/modules/model-editor/view/components/management/UserInteractionModal.tsx:47, 51, 78, 133-143).
5. **Given** a notification, **Then** the message and an "OK" button are shown.
6. **Given** the user submits an answer, **Then** the overlay shows "Resuming propagation…" and polling continues until completion or the next question.
7. **Given** the task waits for interaction but the question is not yet available, **Then** the overlay shows "Waiting for interaction prompt…".
8. **Given** a question without a message, **Then** the dialog shows "Please respond to continue propagation." (src/modules/model-editor/view/components/management/UserInteractionModal.tsx:130).

*Test coverage*: The confirmation flow is covered at hook level (dialog phase reached, answer posted as built by the response builder, completion) by `useAsyncPropagation.test.ts`; the "Resuming propagation…" text is not asserted. Response payloads for confirmation and single selection are covered by `src/modules/model-editor/helpers/build-interaction-response.test.ts`. Dialog rendering and free-text retry are untested.

---

### User Story 3 - Park an unresolved question as an open inconsistency (Priority: P2)

Instead of answering, the user can close the question dialog with "X". The server parks the paused propagation task (it keeps waiting for an answer; backend modules/vsums/async/AsyncTaskStatus.java:52-64) and records it as an open inconsistency that can be resolved later from the Inconsistency Hub (feature 005). The view is unloaded locally (without closing it on the server) and the user sees "Open inconsistency saved."

**Why this priority**: Enables deferring decisions to someone with the right knowledge; it feeds the Hub.

**Independent Test**: On a VSUM without an open inconsistency, trigger an interactive propagation, close the dialog with "X", verify the warning notification, the picker shown again, and a new entry under "Open" in the Hub.

**Acceptance Scenarios**:

1. **Given** a pending question in the editor, **When** the user clicks the "X" ("Close dialog and view"), **Then** the server is asked to park the task as an open inconsistency, no answer is posted, the remembered view configuration is cleared and, if the park request succeeds, the dialog and overlay close (for a failed park request see Edge Cases) (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:90-116, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:165-175).
2. **Given** parking, **Then** the server-side view is not closed so the parked task can still finish from the Hub.
3. **Given** parking, **Then** the warning "Open inconsistency saved." is shown and the editor returns to the view picker.
4. **Given** the server reports the task as already inconsistent during polling, **Then** the update ends silently (no error notification) (unreachable with current backend; see FR-015).

*Test coverage*: Scenario 1 is partly covered by `useAsyncPropagation.test.ts` ("defers interaction without posting a response and keeps the task id"): the park request and the absence of an answer are asserted; closing of dialog and overlay and clearing of the remembered configuration are not. Scenarios 2–4 untested.

---

### Edge Cases

- If the park request fails, the request throws before the dialog state is reset, so the question dialog stays open and the pending update is neither resolved nor rejected; the view is nevertheless unloaded locally, the remembered configuration cleared and "Open inconsistency saved." shown. The user can click "X" again or answer. The failure is notified as an error twice (by the client and by the dismiss handler), and the single notification slot is then overwritten by the warning, so the error is effectively not visible (derived from code, not reproduced) [NEEDS CLARIFICATION: intended behaviour when parking fails — keep the view loaded, suppress the warning?] (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:96-99, 108-114, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:165-175, 231-238, src/modules/model-editor/infra/vitruvius-client-impl.ts:23-26, src/common/systems/notification/NotificationProvider.tsx:20-26).
- Parking is refused by the server with HTTP 409 if the task is no longer waiting for an answer or if the VSUM already has another open inconsistency; the text is shown as an error notification and the park-failure behaviour above applies (backend modules/vsums/usecases/PropagationTaskUseCases.java:72-79, backend modules/vsums/usecases/InconsistencyUseCases.java:77-83).
- The question dialog cannot be closed by Escape or backdrop click; only by answering or "X" (src/modules/model-editor/view/components/management/UserInteractionModal.tsx:117).
- An interaction of unknown type shows the message but no answer button; the only way out is "X" (src/modules/model-editor/view/components/management/UserInteractionModal.tsx:179-198, src/modules/model-editor/helpers/build-interaction-response.ts:3-20).
- Notification acknowledgements are sent without any extra field (only class and message) (src/modules/model-editor/helpers/build-interaction-response.ts:37-38).
- Free-text answers are not validated client-side; the server's `validationError` is shown when it re-asks (src/modules/model-editor/view/components/management/UserInteractionModal.tsx:133-143).
- The top bar and the overlay share the same stacking level (modal + 1) and the top bar is rendered later, so it stays above the overlay; it is also above the question dialog, which uses the default modal level (derived from code, not reproduced in a browser). The top-bar controls ("Inconsistency Hub", VSUM chip, "Model knowledge", "Sign out") therefore remain clickable during propagation and while a question is open. Switching to the Hub unmounts the editor without parking or answering, so a pending question and the running update are abandoned on the client [NEEDS CLARIFICATION: should navigation/sign-out be blocked while a task runs?] (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:240-247, src/modules/model-editor/view/components/management/PropagationProgressOverlay.tsx:18, src/modules/model-editor/view/components/management/UserInteractionModal.tsx:117, src/app/App.tsx:23-27).
- The reload workaround for an empty result is documented in code as a known server quirk on first update of a root attribute (src/modules/model-editor/view/hooks/useViewLogic.ts:78-84).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to start an update only when the view has local changes and no propagation is active (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:307-317).
- **FR-002**: System MUST convert the complete local model of the view to the server resource format and start an asynchronous propagation task with it (src/modules/model-editor/view/hooks/useViewLogic.ts:66-77, src/modules/model-editor/view/hooks/useAsyncPropagation.ts:29-41, 169-179).
- **FR-003**: System MUST read the task status, wait 500 ms after each non-terminal status before the next read (no wait after an answer has been submitted), stop after at most 120 reads (interaction rounds included) and then fail with a timeout message; the timeout does not cancel the server task and the view stays marked as changed (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:14-15, 118-167, src/modules/model-editor/view/hooks/useViewLogic.ts:86-97).
- **FR-004**: System MUST cover the editor content below the top bar with a progress overlay showing the current status text while a propagation is running; the top bar stays usable (see Edge Cases) (src/modules/model-editor/view/components/management/PropagationProgressOverlay.tsx:12-24, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:223-229, 240-247).
- **FR-005**: System MUST, on completion, parse the task result as the new resource set, replace the view content and clear the changed flag (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:122-127, src/modules/model-editor/view/hooks/useViewLogic.ts:86-92).
- **FR-006**: System MUST reload the page when the completed result is an empty list (src/modules/model-editor/view/hooks/useViewLogic.ts:78-84).
- **FR-007**: System MUST report failed tasks with the server's error text (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:129-131, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:139-149).
- **FR-008**: System MUST, when a task waits for user interaction with a question, pause polling and show the question dialog (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:56-73, 137-146).
- **FR-009**: System MUST support five question kinds — confirmation, notification, free text, single selection, multi selection — identified by the interaction class name (src/modules/model-editor/helpers/build-interaction-response.ts:3-20, src/modules/model-editor/view/components/management/UserInteractionModal.tsx:76-201).
- **FR-010**: System MUST send the answer as the interaction object carrying class, message and exactly one of `confirmed`, `text`, `selectedIndex`, `selectedIndices` (none for notifications) (src/modules/model-editor/helpers/build-interaction-response.ts:25-48, src/modules/model-editor/view/hooks/useAsyncPropagation.ts:48-54).
- **FR-011**: System MUST show a server-provided validation error for free-text answers and allow re-entry (src/modules/model-editor/types/api-propagation-task.ts:24-25, src/modules/model-editor/view/components/management/UserInteractionModal.tsx:47, 133-143).
- **FR-012**: System MUST resume polling after an answer and show "Resuming propagation…" (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:75-88).
- **FR-013**: Users MUST be able to park a pending question with "X": the client asks the server to park the task, which keeps it waiting for an answer, creates an open inconsistency and returns the full inconsistency record (the client reads only its `id`, and the editor does not use it); no answer is posted, and on success the update ends without an error (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:90-116, src/modules/model-editor/types/api-propagation-task.ts:46-60, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:167, backend modules/vsums/async/AsyncTaskStatus.java:52-64, backend modules/vsums/usecases/PropagationTaskUseCases.java:72-121).
- **FR-014**: System MUST, after the park request (whether it succeeded or failed), unload the view locally without closing it on the server, clear the remembered view configuration and show "Open inconsistency saved." (for a failed request see Edge Cases) (src/modules/model-editor/view/hooks/useViewLogic.ts:111-120, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:165-175).
- **FR-015**: System MUST treat a task reported as INCONSISTENT during polling like a parked task (no error shown); note: the backend never reports INCONSISTENT (backend spec 004), so this path is currently unreachable (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:133-135, src/modules/model-editor/view/hooks/useViewLogic.ts:93-97).
- **FR-016**: System MUST ask for confirmation before starting an update while validation problems exist (see feature 003 FR-016) (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:151-162).
- **FR-017**: System MUST report every failed server request (HTTP status ≥ 400 or network error) with the response text (or the network error message) as an error notification. A failed request during an update (start, status read, answer submission) ends the update, and the update handler notifies the same text a second time; an unparsable task result also ends the update with an error. Examples are a refused start (see US1 scenario 9) and a refused answer submission; for a failed park request see Edge Cases (src/modules/model-editor/infra/vitruvius-client-impl.ts:13-27, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:63-65, 139-149, src/modules/model-editor/view/hooks/useAsyncPropagation.ts:126, 144, backend modules/vsums/usecases/PropagationTaskUseCases.java:44-50).

### Key Entities

- **Propagation task**: task id, view id, state (`RUNNING`, `WAITING_USER_INTERACTION`, `COMPLETED`, `FAILED`, `INCONSISTENT`), created/completed timestamps, error text, pending interaction, result (serialized resource set).
- **User interaction**: class name, message, choices, and answer fields (`confirmed`, `text`, `selectedIndex`, `selectedIndices`), optional server `validationError`.
- **Parked propagation**: task id, view id, inconsistency id, pending interaction; returned by the propagation hook but not used by the editor (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:167).

## Backend Interface (as used)

Base URL: `VITRUVIUS_SERVER_BASE_URL` (see feature 002). No authentication header.

| Method | Path | Request | Response | Source |
|---|---|---|---|---|
| POST | `/v1/views/{viewId}/apply-update/async` | JSON resource set `[{uri, content}]` (see feature 003) | `{taskId}`; HTTP 409 while the VSUM has an open inconsistency | src/modules/model-editor/view/hooks/useAsyncPropagation.ts:29-41, backend modules/vsums/async/AsyncPropagationService.java:57-61 |
| GET | `/v1/tasks/{taskId}` | – | `{taskId, viewId, state, createdAt?, completedAt?, error?, interaction?, result?}`; `result` is a JSON string of the resource set | src/modules/model-editor/view/hooks/useAsyncPropagation.ts:43-46 |
| POST | `/v1/tasks/{taskId}/interaction` | JSON `{eClass, message?, confirmed?|text?|selectedIndex?|selectedIndices?}` | (ignored); HTTP 409 if the task is not waiting for an answer | src/modules/model-editor/view/hooks/useAsyncPropagation.ts:48-54, backend modules/vsums/usecases/PropagationTaskUseCases.java:44-50 |
| POST | `/v1/tasks/{taskId}/inconsistent` | no body | full open-inconsistency record (see feature 005); only `id` is read; HTTP 409 if the task is not waiting or the VSUM has another open inconsistency | src/modules/model-editor/view/hooks/useAsyncPropagation.ts:96-99, backend modules/vsums/controller/PropagationTaskController.java:35-38, backend modules/vsums/usecases/PropagationTaskUseCases.java:72-79 |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Consecutive status reads are at least 500 ms apart (except directly after an answer), at most 120 reads, i.e. at least 60 s of non-interactive waiting plus request time, before timing out (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:14-15, 144-145, 153, 163).
- **SC-002**: Parking a question never sends an answer to the paused task, so the task stays resolvable from the Hub (hook-level test in `useAsyncPropagation.test.ts`, "defers interaction without posting a response and keeps the task id"; src/modules/model-editor/view/hooks/useAsyncPropagation.ts:90-116).
- **SC-003**: An answer to a confirmation question reaches the server in the format produced by the response builder, and the propagation then completes with the server's result (hook-level test in `useAsyncPropagation.test.ts`, which bypasses the dialog; src/modules/model-editor/helpers/build-interaction-response.ts:25-48).
- **SC-004**: DRAFT – proposed target: the overlay appears within 1 s of clicking "Update".
- **SC-005**: DRAFT – proposed target: no propagation result is silently lost (every task ends in an applied result, an error message, or a parked inconsistency).

## Assumptions

- The server implements task-based propagation with the states listed above and keeps tasks in memory (tasks are lost on server restart; see feature 005).
- Each poll waiting on a question does not count towards the timeout beyond one attempt, since polling pauses while the dialog is open (src/modules/model-editor/view/hooks/useAsyncPropagation.ts:137-145).
- Only one propagation per editor tab runs at a time.
