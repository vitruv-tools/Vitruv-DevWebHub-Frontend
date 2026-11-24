# Feature Specification: Inconsistency Hub (List, Discuss, Resolve Parked Inconsistencies)

**Feature Branch**: `005-inconsistency-hub` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: added the missing cancel option in the resolve dialogs, last-answer-only recording, the server's rejection of blank choices, identical-prompt timeouts, page unmounting and two selection races, corrected the Commits tab scope, refresh and detail conditions, fixed SC-004 and narrowed overstated test claims.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find inconsistencies to work on (Priority: P1)

From the editor's top bar the user switches to the "Inconsistency Hub". A left column lists inconsistencies (default: open ones) with title, status chip, short reference, opening date and source → target relation. The user filters by status (Open, Resolved, Failed, All), by VSUM metamodel, and optionally to items "Relevant to me" (see feature 007), then selects one to see its details.

**Why this priority**: Without the list no parked inconsistency can be found or resolved.

**Independent Test**: On a VSUM without an open inconsistency (feature 004), park an inconsistency in the editor, open the Hub, verify it appears under "Open", select it and see title, status, metadata and description.

**Acceptance Scenarios**:

1. **Given** the editor, **When** the user clicks "Inconsistency Hub", **Then** the Hub is shown with the "Open" filter active and a "Editor" button to return.
2. **Given** a status filter chip, **When** clicked, **Then** the list is reloaded from the server for that status and the selection is cleared.
3. **Given** the model filter (funnel icon), **When** a metamodel is chosen, **Then** only items of that metamodel are shown, "Model: `<name>`" is displayed and the selection is cleared; "All models" removes the filter. Available metamodels are taken from the loaded items (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:300-308, 459-491).
4. **Given** "Relevant to me" is on and the user has no model knowledge, **Then** all items are shown with the hint "No model knowledge selected, so every inconsistency is shown."; with model knowledge, items without known involved metamodels also stay visible (src/modules/inconsistency-hub/helpers/relevant-to-user.ts:9-14).
5. **Given** an empty filtered list, **Then** "No inconsistencies for this filter." is shown.
6. **Given** the user selects an item, **Then** the detail pane shows the title with "#`<4-char ref>`", status chip, a line "`<VSUM name or id>` · `<metamodel>` · `<source → target>` · created `<date>`", the description (message, options numbered from 1, and for RESOLVED items with a recorded resolver a "— Resolution —" block with time, resolver, choice and comment) and, except on the Visualization tab, the task id (src/modules/inconsistency-hub/helpers/inconsistency-description.ts:18-26, src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:720-728).
7. **Given** a selected item that is filtered out, **Then** the selection is cleared.
8. **Given** the user clicks "Refresh", **Then** the list is reloaded and the current selection kept if still present; the kept selection is the freshly listed version, so a live question shown earlier (US2 scenario 1) is replaced by the stored one (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:143-150).

*Test coverage*: The list query is covered for the `ALL` filter only by `src/modules/inconsistency-hub/api/inconsistency-api.test.ts` ("lists with optional state filter"); omitting the parameter for Open is not tested. The resolution block of the description is covered by `inconsistency-resolution-helpers.test.ts` (numbered options untested); selection pruning by `selected-if-visible.test.ts`; relation label by `source-target-relation.test.ts`; relevance by `relevant-to-user.test.ts`. The Hub page component is untested.

---

### User Story 2 - Resolve an open inconsistency by answering its question (Priority: P1)

For an open inconsistency whose propagation task is still alive, the user clicks "+ choice", answers the original question in the same dialog type as in the editor (without the "X" option), optionally adds a resolution comment, and confirms with "Resolve". The answer is sent to the paused task, propagation continues (possibly asking further questions), and on completion the resolution (who, the choice and comment of the final answer) is recorded (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:232-235, 263-267). The item then appears under "Resolved".

**Why this priority**: Resolving is the purpose of the Hub.

**Independent Test**: Select an open inconsistency, click "+ choice", choose an option, enter a comment, click "Resolve", verify "Inconsistency resolved; VSUM updated." and the item shown under "Resolved" with the resolution block.

**Acceptance Scenarios**:

1. **Given** an open item, **When** it is selected, **Then** the task status is checked; if the task is waiting with a question, the item's title and message are replaced by the live question.
2. **Given** the task status cannot be read (any error, typically an unknown task after a server restart), **Then** "+ choice" is disabled and a warning explains that the task is no longer active and that the item will move to Failed after Refresh; the server's error text is also shown as an error notification (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:191-193, 731-738, src/modules/model-editor/infra/vitruvius-client-impl.ts:23-26).
3. **Given** "+ choice" is clicked, **Then** the question dialog opens; after answering, a "Confirm resolution" dialog shows "Choice: `<label>`" and an optional comment field. "Back" returns to the question dialog. Neither dialog offers a way to cancel (see Edge Cases) (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:208-212, 824-847, src/modules/inconsistency-hub/view/components/ResolutionCommentDialog.tsx:49-53).
4. **Given** "Resolve" is clicked, **Then** the answer is submitted, a progress overlay shows "Submitting answer…" and progress messages until the task completes, fails, or asks a different question.
5. **Given** the task asks a further question (or rejects a free-text answer), **Then** the question dialog reopens with the new question (validation errors are also shown as a warning notification).
6. **Given** the task completes, **Then** "Inconsistency resolved; VSUM updated." is shown, after that the resolution (resolver = user name, username or e-mail, else "anonymous"; choice label and trimmed comment, omitted if empty, both of the final answer only) is recorded on the server, the filter switches to "Resolved", the Comments tab is selected and the item is reselected; reselection is not guaranteed (see Edge Cases) (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:141, 232-235, 258-279).
7. **Given** the task fails, **Then** the error (or "Propagation failed") is shown and the list refreshed; **Given** it ends inconsistent, **Then** "Task ended inconsistent without completing." is shown (unreachable today: the backend never reports INCONSISTENT, backend spec 004).
8. **Given** the server reports "not found" while resolving, **Then** a warning explains the task was lost and suggests creating a new inconsistency from the editor.

*Test coverage*: Resolution recording request covered by `inconsistency-api.test.ts` ("records resolution metadata"); choice labels by `describe-interaction-choice.test.ts` and `inconsistency-resolution-helpers.test.ts`. The resolve flow and `pollUntilCompleteOrNextInteraction` are untested.

---

### User Story 3 - Discuss an inconsistency (Priority: P2)

On the "Comments" tab the user reads all comments (author initial avatar, author, time, text) and posts new ones. For open items, "+ choice" is also offered next to the comment box.

**Why this priority**: Supports collaborative decisions, but resolving works without it.

**Independent Test**: Select an item, write a comment, click "Comment", verify it appears in the list with the user's name.

**Acceptance Scenarios**:

1. **Given** the Comments tab, **Then** comments are loaded and listed; errors are shown inline and, by the client, also as an error notification (src/modules/inconsistency-hub/view/components/tabs/CommentsTab.tsx:38-48, 67-68, src/modules/model-editor/infra/vitruvius-client-impl.ts:23-26).
2. **Given** an empty or whitespace-only draft, **Then** "Comment" is disabled.
3. **Given** a draft, **When** "Comment" is clicked, **Then** the trimmed text is posted with the user's name, username or e-mail (else "anonymous") as author, the draft is cleared and the list reloaded (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:141, src/modules/inconsistency-hub/view/components/tabs/CommentsTab.tsx:54-72).

*Test coverage*: Post + list comments covered by `inconsistency-api.test.ts` ("posts and lists comments"). Component untested.

---

### User Story 4 - Review the change history of an inconsistency (Priority: P3)

The "Commits" tab lists all recorded view updates of the inconsistency's VSUM (not only those related to the inconsistency), newest first as returned by the server: view type, timestamp, snapshot size in characters and the selected object classes (backend modules/vsums/usecases/InconsistencyUseCases.java:164-169).

**Why this priority**: Context for reviewers; not needed to resolve.

**Independent Test**: Select an item with recorded updates and verify the list entries.

**Acceptance Scenarios**:

1. **Given** the Commits tab, **Then** each update shows "`<view type>` or View update", "`<timestamp>` or No timestamp · snapshot `<n>` chars · `<classes>`".

*Test coverage*: Request covered by `inconsistency-api.test.ts` ("lists view updates for commits tab").

---

### Edge Cases

- Detail tab defaults when an item is selected from the list: "Comments" for open items, "Visualization" for others; after a successful resolution the Comments tab is selected for the now resolved item (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:176, 270).
- The "+ choice" button is shown in the tab bar only when the Comments tab is not active (the Comments tab has its own) (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:771-786).
- Once "+ choice" is clicked, the user cannot cancel: the question dialog has no "X" and ignores Escape and backdrop clicks, and the "Confirm resolution" dialog offers only "Back" (to the question) and "Resolve". The only exits are resolving or reloading the page; for a question of unknown type the dialog has no button at all [NEEDS CLARIFICATION: should both dialogs offer Cancel?] (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:208-212, 824-847, src/modules/model-editor/view/components/management/UserInteractionModal.tsx:117, 122-126, 178-199, src/modules/inconsistency-hub/view/components/ResolutionCommentDialog.tsx:32, 49-53).
- While waiting for the next question after an answer, a re-poll that still shows the same question (same class, message and choices, without validation error) is treated as "still consuming the answer". A follow-up question identical to the answered one is therefore not shown and the resolution ends with "Timed out waiting for propagation to finish" after 120 polls, although the backend switches the task to RUNNING as soon as the answer arrives (derived from code, not reproduced) [NEEDS CLARIFICATION: is the heuristic still needed?] (src/modules/inconsistency-hub/api/inconsistency-api.ts:128-171, 181, backend modules/vsums/async/AsyncTaskStatus.java:120-131).
- The resolution is only recorded if the task completed; if recording fails after a successful propagation, the VSUM is updated and an error notification is shown (if the error text contains "not found", the lost-task warning is shown instead); the server has already set the item to RESOLVED on task completion (backend InconsistencyUseCases.java:107-112), so it is Resolved without resolver, choice or comment [NEEDS CLARIFICATION: should resolver/choice be recorded atomically with task completion?] *(Cross-checked 2026-11-23 against backend 06856f2.)* (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:258-267, 280-290).
- An empty free-text answer or a multi-selection with no option yields an empty choice label; the server rejects recording with "choice is required" (HTTP 400) after the VSUM has already been updated, so the item stays Resolved without resolver, choice or comment [NEEDS CLARIFICATION: should blank answers be described with a placeholder label or prevented?] (src/modules/inconsistency-hub/helpers/describe-interaction-choice.ts:19-28, backend modules/vsums/usecases/InconsistencyUseCases.java:179-181).
- After a successful resolution, the list reload in the same handler uses the filter that was active before switching to "Resolved", while switching the filter triggers a second reload; depending on which response arrives last, the reselected item can be cleared again by the visibility rule and the list can show the previous filter's items under the "Resolved" chip (derived from code, not reproduced) [NEEDS CLARIFICATION: known defect?] (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:143-160, 269-279, 322-330).
- Selecting an open item queries its task without checking whether the selection changed meanwhile; a late answer for a previously clicked item replaces the current selection with that item (derived from code, not reproduced) [NEEDS CLARIFICATION: known defect?] (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:174-194).
- Switching between editor and Hub unmounts the other page: unsaved editor changes are discarded without warning, a running editor propagation is abandoned on the client, and on return the editor reopens the view from the remembered configuration (src/app/App.tsx:23-27, src/modules/model-editor/view/hooks/useOpenView.ts:172-184).
- "Not found" detection relies on the error message text containing "not found" (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:281-287).
- Transition of open items with a lost task to "Failed" is expected to be done by the server on Refresh (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:731-738); the server does this on list and get (backend spec 005 FR-008) *(Cross-checked 2026-11-23 against backend 06856f2.)*.
- Resolver identity and comment author are free-text labels from the client; the server cannot verify them (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:141, 263-267).
- List titles are clipped at 80 characters, detail titles at 72 characters plus "…" (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:72-76, 573).
- A helper for an automatic "Resolved this inconsistency…" comment exists but is never used; the server already adds an automatic resolution comment (backend spec 006 FR-005), so using the helper would duplicate it *(Cross-checked 2026-11-23 against backend 06856f2.)* (src/modules/inconsistency-hub/helpers/format-resolution-comment.ts:1-18).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to switch between editor and Hub via top-bar buttons; only one page is mounted at a time, so switching discards the other page's client state (see Edge Cases) (src/app/App.tsx:11-27, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:265-267, src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:359).
- **FR-002**: System MUST list inconsistencies from the server filtered by status Open (default), Resolved, Failed or All (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:61-66, 143-160, src/modules/inconsistency-hub/api/inconsistency-api.ts:18-25).
- **FR-003**: Users MUST be able to filter the loaded list by VSUM metamodel name (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:300-320, 434-492).
- **FR-004**: Users MUST be able to restrict the list to items relevant to their model knowledge (see feature 007) (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:310-320, 509-529).
- **FR-005**: System MUST clear the selection when the selected item is no longer visible under the current filters (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:322-330, src/modules/inconsistency-hub/helpers/selected-if-visible.ts:4-12).
- **FR-006**: System MUST show per list item the title, status chip (Open = green, Failed = red, Resolved = neutral), short reference, opening date and source→target relation for known metamodels (AmaltheaAscet → "Amalthea → Ascet", SystemRootVsum → "System → Root") (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:68-108, 553-611, src/modules/inconsistency-hub/helpers/source-target-relation.ts:10-31).
- **FR-007**: System MUST show the detail header, metadata line, description with options numbered from 1 and, for RESOLVED items with a recorded resolver, the resolution record, and (except on the Visualization tab) the task id (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:332-341, 646-729, src/modules/inconsistency-hub/helpers/inconsistency-description.ts:6-43).
- **FR-008**: System MUST, when an open item is selected, query its task; replace title/message with the live question if waiting; and mark the task dead if the query fails (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:162-194).
- **FR-009**: System MUST allow answering only for open items with a known question and a task not known to be dead (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:297-298, 731-738).
- **FR-010**: System MUST reuse the editor's question dialog without the park ("X") option (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:824-831).
- **FR-011**: System MUST show a "Confirm resolution" step with the human-readable choice and an optional comment, with "Back" returning to the question; neither this step nor the question dialog can be cancelled (see Edge Cases) (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:196-212, 833-847, src/modules/inconsistency-hub/view/components/ResolutionCommentDialog.tsx:22-56).
- **FR-012**: System MUST describe answers as: chosen option text (index as fallback), comma-joined options, "Yes"/"No", the free text, "Acknowledged", or "—" (src/modules/inconsistency-hub/helpers/describe-interaction-choice.ts:7-33).
- **FR-013**: System MUST submit the answer to the parked task and poll (500 ms wait after each status that does not end polling, max 120 polls) until completion, failure, inconsistency, or a different question (src/modules/inconsistency-hub/api/inconsistency-api.ts:15-16, 140-182, src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:214-231).
- **FR-014**: System MUST re-open the question dialog for follow-up questions and show free-text validation errors as warnings (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:232-240).
- **FR-015**: System MUST, on completion, notify success, then record the resolution (resolver, choice label and optional comment of the final answer), switch to the Resolved filter and the Comments tab and try to reselect the item; reselection can fail (see Edge Cases) (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:232-235, 258-279).
- **FR-016**: System MUST report failure, inconsistent ending and lost tasks with distinct messages (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:242-256, 280-290).
- **FR-017**: System MUST block the Hub with a progress overlay while resolving (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:822).
- **FR-018**: Users MUST be able to read and post comments; empty comments are not allowed; author is the user's display name or "anonymous" (src/modules/inconsistency-hub/view/components/tabs/CommentsTab.tsx:38-72, 133-171, src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:141).
- **FR-019**: System MUST list on the Commits tab all view updates the server returns for the inconsistency, which are all recorded view updates of its VSUM (src/modules/inconsistency-hub/view/components/tabs/CommitsTab.tsx:17-57, backend modules/vsums/usecases/InconsistencyUseCases.java:164-169).
- **FR-020**: Users MUST be able to refresh the list manually; there is no periodic refresh, but the list also reloads when the status filter changes and after a resolution attempt completes, fails or ends inconsistent (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:143-160, 246, 254, 271, 370-378).
- **FR-021**: The Hub MUST offer sign-out and model-knowledge settings in its top bar (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:379-395).

### Key Entities

- **Inconsistency**: id, VSUM id/name, metamodel name, task id, view id, title, message, interaction (question), state (`OPEN`, `RESOLVED`, `FAILED`), created/resolved timestamps, resolved by, resolution choice, resolution comment, involved metamodels.
- **Comment**: id, inconsistency id, author, body, created timestamp.
- **View update summary**: id, VSUM id, view type name, selected object class names, timestamp, resource set length.

## Backend Interface (as used)

Base URL: `VITRUVIUS_SERVER_BASE_URL` (see feature 002). No authentication header.

| Method | Path | Request | Response | Source |
|---|---|---|---|---|
| GET | `/v1/inconsistencies` | optional query `state=RESOLVED|FAILED|ALL` (omitted for OPEN) | `OpenInconsistency[]` | src/modules/inconsistency-hub/api/inconsistency-api.ts:18-25 |
| GET | `/v1/inconsistencies/{id}` | – | `OpenInconsistency` — **unused** | src/modules/inconsistency-hub/api/inconsistency-api.ts:34-40 |
| GET | `/v1/inconsistencies/{id}/comments` | – | `InconsistencyComment[] {id, inconsistencyId, author, body, createdAt?}` | src/modules/inconsistency-hub/api/inconsistency-api.ts:42-48 |
| POST | `/v1/inconsistencies/{id}/comments` | JSON `{author?, body}` | `InconsistencyComment` | src/modules/inconsistency-hub/api/inconsistency-api.ts:50-61 |
| POST | `/v1/inconsistencies/{id}/resolution` | JSON `{resolvedBy, choice, comment?}` | `OpenInconsistency`; HTTP 400 if `resolvedBy` or `choice` is blank | src/modules/inconsistency-hub/api/inconsistency-api.ts:63-78, backend modules/vsums/usecases/InconsistencyUseCases.java:176-181 |
| GET | `/v1/inconsistencies/{id}/view-updates` | – | `ViewUpdateSummary[] {id, vsumId?, viewTypeName?, selectedObjectEClassNames?, timestamp?, resourceSetLength}`: all view updates of the inconsistency's VSUM, newest first | src/modules/inconsistency-hub/api/inconsistency-api.ts:80-86, backend modules/vsums/usecases/InconsistencyUseCases.java:164-169 |
| GET | `/v1/tasks/{taskId}` | – | `PropagationTaskStatus` (see feature 004) | src/modules/inconsistency-hub/api/inconsistency-api.ts:108-114 |
| POST | `/v1/tasks/{taskId}/interaction` | JSON interaction answer (see feature 004) | (ignored) | src/modules/inconsistency-hub/api/inconsistency-api.ts:116-126 |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Post-answer polling: status reads at least 500 ms apart, at most 120 polls, then "Timed out waiting for propagation to finish" (src/modules/inconsistency-hub/api/inconsistency-api.ts:15-16, 168, 174, 179, 181).
- **SC-002**: A recorded resolution shows the resolver, the choice label and the comment as entered by the user (comment trimmed, omitted when blank) (page logic src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:263-267, untested; `inconsistency-api.test.ts` "records resolution metadata" covers only the request shape).
- **SC-003**: DRAFT – proposed target: a user resolves a parked inconsistency with a single question in under 1 minute from opening the Hub.
- **SC-004**: DRAFT – proposed target: 0 items that are RESOLVED on the server but lack resolver or choice (see edge cases on non-atomic recording and blank choices).

## Assumptions

- The server creates inconsistencies when a task is parked (feature 004) and moves them to Failed when their task is lost or fails; a failed task's error text replaces the item's message (backend modules/vsums/async/AsyncPropagationService.java:105-106, backend modules/vsums/usecases/InconsistencyUseCases.java:115-139).
- The server allows at most one open inconsistency per VSUM and refuses new updates to that VSUM until it is resolved (feature 004) (backend modules/vsums/usecases/InconsistencyUseCases.java:77-83, backend modules/vsums/async/AsyncPropagationService.java:57-61).
- Parked tasks live in server memory only; a server restart makes open items unresolvable.
- Any signed-in user may comment on and resolve any inconsistency; there are no roles or permissions in the client.
