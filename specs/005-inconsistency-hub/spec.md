# Feature Specification: Inconsistency Hub (List, Discuss, Resolve Parked Inconsistencies)

**Feature Branch**: `005-inconsistency-hub` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: added the missing cancel option in the resolve dialogs, last-answer-only recording, the server's rejection of blank choices, identical-prompt timeouts, page unmounting and two selection races, corrected the Commits tab scope, refresh and detail conditions, fixed SC-004 and narrowed overstated test claims.

> **Updated 2026-12-01** to frontend main f6949ec and PR #5: reselection after a resolution is now reliable, lists and tabs ignore stale responses, notifications no longer reload the list, test notes are updated, and comment tagging from open PR #5 is added as User Story 5 with its differences from the 2026-12-01 decisions.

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
9. **Given** a list request is still pending, **When** the filter changes or "Refresh" is clicked, **Then** "Refresh" is disabled while loading, the previous list stays visible until the new one arrives, and only the newest response is shown; a late response for an earlier filter or request is ignored (main f6949ec: src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:147-161, 363, src/common/hooks/useAsyncData.ts:33-82). At 08b90a7 the last response to arrive won.

*Test coverage*: The list query is covered for the `ALL` filter only by `src/modules/inconsistency-hub/api/inconsistency-api.test.ts` ("lists with optional state filter"); omitting the parameter for Open is not tested. The resolution block of the description is covered by `inconsistency-resolution-helpers.test.ts` (numbered options untested); selection pruning by `selected-if-visible.test.ts`; relation label by `source-target-relation.test.ts`; relevance by `relevant-to-user.test.ts`. Since main f6949ec, `src/modules/inconsistency-hub/view/components/InconsistencyHubPage.test.tsx` covers loading and showing the Open list, a failed load, scenario 9, Refresh, keeping the reloaded copy of the selection (scenario 8) and dropping a selection that is no longer visible (scenario 7); the rest of the page is untested.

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
6. **Given** the task completes, **Then** "Inconsistency resolved; VSUM updated." is shown, after that the resolution (resolver = user name, username or e-mail, else "anonymous"; choice label and trimmed comment, omitted if empty, both of the final answer only) is recorded on the server, the filter switches to "Resolved", the Comments tab is selected, the Resolved list is loaded once and the selection moves to the item's copy in that list (main f6949ec: src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:145, 259-274, 158-161). At 08b90a7 reselection was not guaranteed (see Edge Cases).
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
4. **Given** another item is selected while comments are loading or reloading after a post, **Then** the list is emptied, "Loading comments…" is shown and only the comments of the newly selected item appear; a late response for the previous item is ignored. A posting error is shown until the next post or until another item is selected, and a loading error is cleared on reload (main f6949ec: src/modules/inconsistency-hub/view/components/tabs/CommentsTab.tsx:36-53, 67). At 08b90a7 the reload after posting was unguarded and could show the previous item's comments.

*Test coverage*: Post + list comments covered by `inconsistency-api.test.ts` ("posts and lists comments"). Since main f6949ec, `src/modules/inconsistency-hub/view/components/tabs/CommentsTab.test.tsx` covers loading, the inline load error, posting with reload, and scenario 4.

---

### User Story 4 - Review the change history of an inconsistency (Priority: P3)

The "Commits" tab lists all recorded view updates of the inconsistency's VSUM (not only those related to the inconsistency), newest first as returned by the server: view type, timestamp, snapshot size in characters and the selected object classes (backend modules/vsums/usecases/InconsistencyUseCases.java:164-169).

**Why this priority**: Context for reviewers; not needed to resolve.

**Independent Test**: Select an item with recorded updates and verify the list entries.

**Acceptance Scenarios**:

1. **Given** the Commits tab, **Then** each update shows "`<view type>` or View update", "`<timestamp>` or No timestamp · snapshot `<n>` chars · `<classes>`".
2. **Given** another item is selected while view updates are loading, **Then** the list and any previous error are cleared, loading is shown and only the newest response is listed (main f6949ec: src/modules/inconsistency-hub/view/components/tabs/CommitsTab.tsx:14-23). At 08b90a7 the previous list stayed until the new one arrived, and a late response could replace it.

*Test coverage*: Request covered by `inconsistency-api.test.ts` ("lists view updates for commits tab"). Since main f6949ec, `src/modules/inconsistency-hub/view/components/tabs/CommitsTab.test.tsx` covers loading, the error text and scenario 2.

---

### User Story 5 - Tag users and metamodels in comments (Priority: P3) — *proposed in open PR #5 (head c39ba71), not on main*

While writing a comment the user types `@` and picks a user or a metamodel from a suggestion list. The tag stays plain text; the server recognises it when the comment is saved and returns it with the comment. Comments show recognised tags highlighted with a hint; tags that reach the signed-in user, directly or through a metamodel they know, are emphasised (PR #5 head c39ba71: src/modules/inconsistency-hub/view/components/tabs/CommentsTab.tsx, MentionTextField.tsx, helpers/mentions.ts; base main f6949ec). The backend side is on backend main fa9c47f (`MentionService`, `InconsistencyCommentMention`, `CommentMentionResponse`).

**Why this priority**: Directs a discussion to the people who can judge it; commenting and resolving work without it.

**Independent Test** (PR branch): Sign in as two users, let one save model knowledge for a metamodel, write "@<user> and @<metamodel>" in a comment, and verify both tags are highlighted with their hints and the comment is emphasised for each reached user.

**Acceptance Scenarios** (PR #5 head c39ba71):

1. **Given** the comment box, **When** `@` is typed at the start of a word (not after a letter, digit, `_` or `@`, so `a@b` opens nothing), **Then** a list of up to 8 suggestions opens: users from `GET /v1/users` (label = display name, else username) and all metamodels of the knowledge catalog (label plus "· everyone who knows this" and a "metamodel" chip). Matches are ranked name prefix, then label word prefix, then substring; an empty query lists everything (helpers/mentions.ts:59-77, 129-160; MentionTextField.tsx:62-69, 177-206; CommentsTab.tsx:187-210; InconsistencyHubPage.tsx:121, 792-793).
2. **Given** the list is open, **Then** ↑/↓ move the highlight, Enter or a click inserts `@name ` and drops the rest of the word at the caret, Tab inserts it and keeps the rest, and Escape or a click outside closes the list for that tag; a click inside the text box keeps it open; during IME composition keys are left to the IME (MentionTextField.tsx:84-119, 159-167; helpers/mentions.ts:92-110).
3. **Given** the user list cannot be loaded, **Then** the error is only logged, and users can still be tagged by typing the name (CommentsTab.tsx:187-190).
4. **Given** "Comment" is clicked, **Then** the request is unchanged: `{author, body}` with the trimmed text; no tag data is sent (CommentsTab.tsx:216-234).
5. **Given** a comment whose response carries `mentions`, **Then** exactly those names are highlighted where they occur as whole tags. Each shows its hint in brackets and as a tooltip: the display name for a user; for a metamodel "Notifies <usernames>", or "<label> (metamodel)" when nobody knows it. Without a `mentions` field (older server), all suggestion names found in the text are highlighted (CommentsTab.tsx:86-165; helpers/mentions.ts:36-47, 168-200).
6. **Given** a tag reaches the signed-in user, **Then** it is shown bold in the warning colour with "· You are tagged" in the tooltip, and the comment card gets a 4 px warning border (CommentsTab.tsx:66-83, 108-145, 243-253; helpers/mentions.ts:116-123).

*Test coverage* (PR branch): `helpers/mentions.test.ts`, `MentionTextField.test.tsx`, `CommentsTab.test.tsx`, `user-api.test.ts` (listUsers).

**Differences from the decisions of 2026-12-01** (joint specs; the PR is not yet adapted):

- [Decided 2026-12-01: `@name` tags users only and `#name` tags metamodels; no username is reserved (joint 004 FR-030, joint 001 FR-020)] — PR differs: users and metamodels share `@`. The backend on main also refuses profiles whose username equals a metamodel name (409 "Username is reserved by a metamodel").
- [Decided 2026-12-01: an installation setting (`names` default, `count`, `none`) decides how metamodel tags show their recipients; the recipients at posting time are saved and shown together with today's recipients (joint 004 FR-030)] — PR differs: it always lists today's recipients by name.
- [Decided 2026-12-01: tags send no notification; recipients are labelled "Reaches …" (joint 004 FR-030)] — PR differs: it labels them "Notifies …" and "everyone who knows this".
- [Decided 2026-12-01: autocomplete after `@` uses the signed-in name search `GET /api/v1/users?query=…` (at most 10 matches), suggestions after `#` come from the knowledge catalog, and there is no full user list (joint 001 FR-024)] — PR differs: it loads the full `GET /v1/users` directory once per Comments tab.
- [Decided 2026-11-24: every Vitruvius-server request carries the Keycloak access token as Bearer token (joint 001 FR-019, joint 004 FR-022)] — PR differs: like every request on main, `GET /v1/users` and the comment requests send no token, and the author is still the free-text display name.
- Tag boundaries differ from the server's parser: the server also rejects `@` after `.`, `+`, `%` or `-` and a name followed by `@` or by `.`/`+`/`-` and a word character, so the browser can highlight, for example, `@ada` inside `@ada.later` when the same comment also contains a real `@ada` (helpers/mentions.ts:182-185 vs. backend `MentionService.java:51-52`; open review thread on the PR).

---

### Edge Cases

- Detail tab defaults when an item is selected from the list: "Comments" for open items, "Visualization" for others; after a successful resolution the Comments tab is selected for the now resolved item (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:176, 270).
- The "+ choice" button is shown in the tab bar only when the Comments tab is not active (the Comments tab has its own) (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:771-786).
- Once "+ choice" is clicked, the user cannot cancel: the question dialog has no "X" and ignores Escape and backdrop clicks, and the "Confirm resolution" dialog offers only "Back" (to the question) and "Resolve". The only exits are resolving or reloading the page; for a question of unknown type the dialog has no button at all [NEEDS CLARIFICATION: should both dialogs offer Cancel?] (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:208-212, 824-847, src/modules/model-editor/view/components/management/UserInteractionModal.tsx:117, 122-126, 178-199, src/modules/inconsistency-hub/view/components/ResolutionCommentDialog.tsx:32, 49-53).
- While waiting for the next question after an answer, a re-poll that still shows the same question (same class, message and choices, without validation error) is treated as "still consuming the answer". A follow-up question identical to the answered one is therefore not shown and the resolution ends with "Timed out waiting for propagation to finish" after 120 polls, although the backend switches the task to RUNNING as soon as the answer arrives (derived from code, not reproduced) [NEEDS CLARIFICATION: is the heuristic still needed?] (src/modules/inconsistency-hub/api/inconsistency-api.ts:128-171, 181, backend modules/vsums/async/AsyncTaskStatus.java:120-131).
- The resolution is only recorded if the task completed; if recording fails after a successful propagation, the VSUM is updated and an error notification is shown (if the error text contains "not found", the lost-task warning is shown instead); the server has already set the item to RESOLVED on task completion (backend InconsistencyUseCases.java:107-112), so it is Resolved without resolver, choice or comment [NEEDS CLARIFICATION: should resolver/choice be recorded atomically with task completion?] *(Cross-checked 2026-11-23 against backend 06856f2.)* (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:258-267, 280-290).
- An empty free-text answer or a multi-selection with no option yields an empty choice label; the server rejects recording with "choice is required" (HTTP 400) after the VSUM has already been updated, so the item stays Resolved without resolver, choice or comment [NEEDS CLARIFICATION: should blank answers be described with a placeholder label or prevented?] (src/modules/inconsistency-hub/helpers/describe-interaction-choice.ts:19-28, backend modules/vsums/usecases/InconsistencyUseCases.java:179-181).
- *Fixed on main f6949ec (2fbcda3):* at 08b90a7, after a successful resolution, the list reload in the same handler used the filter that was active before switching to "Resolved", while switching the filter triggered a second reload. Depending on which response arrived last, the reselected item could be cleared again by the visibility rule, and the list could show the previous filter's items under the "Resolved" chip (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:143-160, 269-279, 322-330). On main a single guarded reload with the Resolved filter runs (main f6949ec: InconsistencyHubPage.tsx:270-274).
- *Fixed on main f6949ec (0b43de7):* at 08b90a7 the notification function changed identity on every render, so every notification shown or dismissed anywhere silently reloaded the Hub list (src/common/systems/notification/NotificationProvider.tsx:25-28). On main it is stable (main f6949ec: src/common/systems/notification/NotificationProvider.tsx:22), so the list reloads only as stated in FR-020.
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
- **FR-015**: System MUST, on completion, notify success, then record the resolution (resolver, choice label and optional comment of the final answer), switch to the Resolved filter and the Comments tab, load the Resolved list once and reselect the item from it, unless the model or relevance filter hides it (main f6949ec: src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:158-161, 259-274, 318-323). At 08b90a7 reselection could fail (see Edge Cases).
- **FR-016**: System MUST report failure, inconsistent ending and lost tasks with distinct messages (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:242-256, 280-290).
- **FR-017**: System MUST block the Hub with a progress overlay while resolving (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:822).
- **FR-018**: Users MUST be able to read and post comments; empty comments are not allowed; author is the user's display name or "anonymous" (src/modules/inconsistency-hub/view/components/tabs/CommentsTab.tsx:38-72, 133-171, src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:141).
- **FR-019**: System MUST list on the Commits tab all view updates the server returns for the inconsistency, which are all recorded view updates of its VSUM (src/modules/inconsistency-hub/view/components/tabs/CommitsTab.tsx:17-57, backend modules/vsums/usecases/InconsistencyUseCases.java:164-169).
- **FR-020**: Users MUST be able to refresh the list manually; there is no periodic refresh, but the list also reloads when the status filter changes and after a resolution attempt completes, fails or ends inconsistent (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:143-160, 246, 254, 271, 370-378). On main f6949ec these are the only triggers; at 08b90a7 every notification also reloaded the list (see Edge Cases) (main f6949ec: InconsistencyHubPage.tsx:147-156, 247, 255, 272-274, 363).
- **FR-022**: System MUST show, for the Hub list and for the Comments, Commits and Visualization tabs, only the response to the newest request for the current filter or item; late responses MUST be ignored. On an item change the tabs clear their content and show loading, while the list keeps the previous items visible during a reload (main f6949ec: src/common/hooks/useAsyncData.ts:33-82, src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:147-161, tabs/CommentsTab.tsx:36-53, tabs/CommitsTab.tsx:14-23, tabs/FilesChangedTab.tsx:136-155). Not covered: the task query on selecting an OPEN item (see Edge Cases).
- **FR-023**: *Proposed in open PR #5 (head c39ba71), not on main.* The comment box MUST offer `@` autocomplete over users from `GET /v1/users` and all knowledge-catalog metamodels, with keyboard and mouse completion as in User Story 5, scenarios 1-3; the comment is sent as plain text (PR #5: helpers/mentions.ts, MentionTextField.tsx, tabs/CommentsTab.tsx:187-234, src/modules/users/api/user-api.ts:73-75). [Decided 2026-12-01: `@` for users via the signed-in name search, `#` for metamodels via the catalog, Bearer token on every request (joint 004 FR-030, joint 001 FR-019, FR-024)] — PR differs.
- **FR-024**: *Proposed in open PR #5 (head c39ba71), not on main.* The Comments tab MUST highlight the tags the server returns in `mentions` with a hint (display name; for metamodels the reached usernames) and emphasise tags and comments that reach the signed-in user (User Story 5, scenarios 5-6) (PR #5: tabs/CommentsTab.tsx:66-165, 243-253, helpers/mentions.ts:36-47, 116-123, 168-200). [Decided 2026-12-01: recipients shown per installation setting (`names`, `count`, `none`), recipients at posting time and today's both shown, labelled "Reaches …" (joint 004 FR-030)] — PR differs: it always shows today's recipients by name as "Notifies …".
- **FR-021**: The Hub MUST offer sign-out and model-knowledge settings in its top bar (src/modules/inconsistency-hub/view/components/InconsistencyHubPage.tsx:379-395).

### Key Entities

- **Inconsistency**: id, VSUM id/name, metamodel name, task id, view id, title, message, interaction (question), state (`OPEN`, `RESOLVED`, `FAILED`), created/resolved timestamps, resolved by, resolution choice, resolution comment, involved metamodels.
- **Comment**: id, inconsistency id, author, body, created timestamp; with PR #5 also `mentions`.
- **Comment tag** (*PR #5, not on main*): kind (`USER` or `METAMODEL`), name (text after `@`), label (display name or metamodel label), users (usernames the tag reaches).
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
| GET | `/v1/users` | – (no token) | `UserProfile[]` directory (username, display name) — *PR #5 only, not on main* | PR #5 head c39ba71: src/modules/users/api/user-api.ts:73-75; backend main fa9c47f `modules/users/usecases/UserProfileUseCases.java:111-117` |

With PR #5 the comment responses (GET list and POST) also carry `mentions?: [{kind: "USER"|"METAMODEL", name, label, users: string[]}]`, which the server fills by parsing the body when the comment is saved and resolves again on each read. The browser ignores the field in the POST response and reloads the list (PR #5 head c39ba71: src/modules/inconsistency-hub/types/open-inconsistency.ts:27-45; backend main fa9c47f `modules/vsums/usecases/InconsistencyUseCases.java:202-240, 249-298`, `dtos/CommentMentionResponse.java:10-11`).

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
