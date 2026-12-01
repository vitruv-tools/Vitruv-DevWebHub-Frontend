# Feature Specification: VSUM and View Management (Create, Open, Restore, Rename, Delete, Close)

**Feature Branch**: `002-vsum-and-view-management` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: corrected the restore and error paths (empty picker, unhandled view-opening errors, non-silent server-VSUM probe), added server-side constraints (one open view per VSUM, 409 on an open inconsistency), stated the multi-selection default, withdrew FR-017 as a requirement and corrected overstated test claims.

> **Updated 2026-12-01** to frontend main f6949ec and PR #5: reopening the picker with a remembered view now shows the loading state, and the picker hook is now tested.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open a view on an existing VSUM (Priority: P1)

A signed-in user with no open view is presented with a full-screen picker of three columns: VSUMs, the view types of the chosen VSUM, and the selectable objects of the chosen view type. Choosing objects opens a view whose model content is loaded into the editor.

**Why this priority**: Opening a view is the entry point to all model work (editing, propagation, parking inconsistencies).

**Independent Test**: With a running Vitruvius server that has at least one VSUM, pick VSUM → view type → object(s) and verify the editor shows the model tree.

**Acceptance Scenarios**:

1. **Given** no open view and no remembered view configuration, **When** the editor is shown, **Then** the picker loads metamodels and VSUMs and lists the VSUMs by name.
2. **Given** the picker, **When** the user selects a VSUM, **Then** its view types are loaded and shown in a second column; any previous view-type and object selection is reset.
3. **Given** a selected VSUM, **When** the user selects a view type, **Then** a selector is created on the server and its selectable objects are listed by class name.
4. **Given** multi-selection is enabled by configuration, **When** the user toggles objects and clicks "Open View", **Then** the view is opened with all toggled objects; the button is disabled while nothing is selected.
5. **Given** multi-selection is disabled, **When** the user clicks an object, **Then** the view is opened immediately with that single object.
6. **Given** the user confirms the object selection, **Then** the configuration (VSUM, view type, selected object classes) is remembered in the browser *before* the view is opened on the server; then the metamodel (class structure) of the VSUM is loaded, the VSUM name appears as a chip in the top bar, the view is opened on the server and its resources are shown in the editor (src/modules/model-editor/view/hooks/useOpenView.ts:90-96, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:113-137).

*Test coverage*: Since main f6949ec, `src/modules/model-editor/view/hooks/useOpenView.test.ts` covers the hook: the picker shown at once and loaded without a remembered configuration, nothing loaded while closed, loading on a later opening; `OpenViewModal` has no component test. For SET_VIEW, `src/modules/model-editor/state/manage-view-reducer.test.ts` covers only matching each resource's root class to an ecore model, the resulting order and the missing-root-type error; the resource converter is mocked there (manage-view-reducer.test.ts:7-11). The resource conversion itself is covered by `resources-api-to-structured-converter.test.ts` (one fixture).

---

### User Story 2 - Reopen the last view automatically (Priority: P2)

A user who reloads the page returns directly to the view they last opened, without re-picking.

**Why this priority**: The app reloads itself after several operations (close view, certain updates), so restoring the view is needed for a usable workflow.

**Independent Test**: Open a view, reload the browser, verify the same view is shown without the picker.

**Acceptance Scenarios**:

1. **Given** a remembered configuration whose VSUM, view type and all object classes still exist, **When** the editor is shown, **Then** the view is opened directly while "Loading VSUMs…" is displayed. This also holds when the picker is reopened on the same page (main f6949ec: src/modules/model-editor/view/hooks/useOpenView.ts:39-59); at 08b90a7 a reopened picker kept showing the old, clickable columns while the view was restored in the background.
2. **Given** a remembered configuration whose VSUM, view type or any object class no longer exists, **When** restoring, **Then** the remembered configuration is discarded and the picker is shown, but without loading VSUMs or metamodels: no VSUM is listed and the create dialog offers no metamodel until the page is reloaded (src/modules/model-editor/view/hooks/useOpenView.ts:110-135, 214) [NEEDS CLARIFICATION: is the empty picker intended, or should it load VSUMs and metamodels as in the no-configuration path?].
3. **Given** a server request fails while the configuration is being resolved (VSUM list, view types, selector), **Then** an error notification is shown, the error is logged as "Failed to restore cached view:", the configuration is discarded and the same empty picker is shown; the fallback that loads metamodels and VSUMs (useOpenView.ts:195-206) is not reached from the restore path (src/modules/model-editor/view/hooks/useOpenView.ts:139-143, 181-185).
4. **Given** the configuration resolves, **When** loading the metamodel or opening the view then fails (for example, the server answers 409 because the VSUM has an open inconsistency), **Then** an error notification is shown but the failure is not handled: "Loading VSUMs…" stays on screen, the configuration is kept and every reload repeats the attempt (src/modules/model-editor/view/hooks/useOpenView.ts:137, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:113-137; backend InternalViewStrategyImpl.java:80-85) [NEEDS CLARIFICATION: intended behaviour when opening the restored view fails?].

*Test coverage*: Since main f6949ec, `useOpenView.test.ts` covers scenario 1 (including reopening with a remembered configuration), scenario 2 for a missing VSUM (picker shown, configuration cleared) and a corrupt stored configuration, which is treated as none, cleared and followed by the loaded picker. Scenarios 3 and 4 are untested.

---

### User Story 3 - Create a new VSUM (Priority: P2)

From the picker, the user clicks "+" and enters name, description and a metamodel chosen from the server's list. The new VSUM is created, the list is reloaded, and the new VSUM is pre-selected so its view types appear.

**Why this priority**: Required to start working with a fresh model; not needed when VSUMs already exist.

**Independent Test**: Click "+", fill name and metamodel, click "Create", verify the new VSUM is listed and selected.

**Acceptance Scenarios**:

1. **Given** the create dialog, **When** "Create" is clicked with an empty (whitespace) name or no metamodel, **Then** nothing happens.
2. **Given** valid input, **When** "Create" is clicked, **Then** the dialog closes, the VSUM is created on the server, the VSUM list is reloaded, and the new VSUM's view types are shown.
3. **Given** the create dialog, **When** "Cancel" is clicked, **Then** the dialog closes without creating anything.

*Test coverage*: None.

---

### User Story 4 - Rename, re-describe or delete the current VSUM (Priority: P3)

Clicking the VSUM chip in the top bar opens a "VSUM Info" dialog where the user can change name and description or delete the VSUM after confirmation.

**Why this priority**: Housekeeping; not needed for the core edit/propagate loop.

**Independent Test**: Open a view, click the chip, change the name, click "Update", verify the chip shows the new name.

**Acceptance Scenarios**:

1. **Given** the dialog, **When** "Update" is clicked with a non-empty name, **Then** name and description are saved on the server, the chip shows the new name and the dialog closes; an empty name is ignored silently.
2. **Given** the dialog, **When** "Delete" is clicked, **Then** a confirmation "Do you really want to delete this VSUM?" is shown; on confirm the VSUM is deleted and the current view is closed.

*Test coverage*: None.

---

### User Story 5 - Close the current view (Priority: P2)

The user closes the open view via the overflow menu; after confirmation the view is released on the server, the remembered configuration is cleared, and the app reloads to the picker.

**Why this priority**: Needed to switch to another VSUM or view type.

**Independent Test**: Choose "Close View" in the top-bar menu, confirm, verify the picker appears.

**Acceptance Scenarios**:

1. **Given** an open view, **When** the user chooses "Close View" and confirms "Do you really want to close the view?", **Then** the server-side view is closed, the remembered configuration is cleared and the page reloads.
2. **Given** the view has unsaved local edits, **When** it is closed, **Then** the edits are discarded; the confirmation text does not mention them (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:177-189, src/modules/model-editor/view/hooks/useViewLogic.ts:101-109).
3. **Given** the close request fails, **Then** an error notification is shown, the view stays open, the remembered configuration is kept and the page does not reload (src/modules/model-editor/view/hooks/useViewLogic.ts:105-108).

*Test coverage*: CLEAR_VIEW state transition covered by `manage-view-reducer.test.ts`; the close flow itself is untested.

---

### Edge Cases

- Every Vitruvius request with HTTP status ≥ 400 or a network failure shows the response body (or error text) in an error notification and aborts the operation (src/modules/model-editor/infra/vitruvius-client-impl.ts:13-28, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:63-65; the error callback and rethrow are covered by `vitruvius-client-impl.test.ts` for status 400 and a network failure; the wiring to the notification is untested).
- If the server reports the special "Vitruv server VSUM" as available, a fixed entry "VitruvServerVsum" (id `00000000-0000-0000-0000-000000000001`, metamodel `VitruvServerVsum`) is prepended to the VSUM list. The probe runs on every VSUM list load. If it answers with status ≥ 400 or fails on the network, the client shows an error notification before the entry is omitted; the entry is omitted silently only when the probe answers 200 without `isAvailable` true, or another status below 400 (src/modules/model-editor/view/hooks/load-vitruv-server-vsum.ts:24-36, src/modules/model-editor/infra/vitruvius-client-impl.ts:17-25, src/modules/model-editor/view/hooks/useVsumApi.ts:56).
- Opening a view whose resource root class is not found in the loaded metamodel throws "Could not find ecore model for root type …"; because the throw happens while rendering, the global error page "Something went wrong" is shown, which offers a reload or clearing the browser storage and reloading (src/modules/model-editor/state/manage-view-reducer.ts:26-38, src/app/ErrorBoundary.tsx:25-40).
- In the picker, if loading the metamodel or opening the view fails, an error notification is shown and the picker's selection has already been reset; if the metamodel loaded but opening the view failed, the VSUM chip shows the VSUM although no view is open. The failure is not otherwise handled (src/modules/model-editor/view/hooks/useOpenView.ts:96-97, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:118-136) [NEEDS CLARIFICATION: intended behaviour when opening a view fails?].
- Opening with selected object ids that are no longer in the selector throws "Could not find all selected objects" (src/modules/model-editor/view/hooks/useOpenView.ts:79-88).
- Restore matches objects by class name only, so with several selectable objects of the same class the first one is chosen; if two selected objects share a class, the id of that first object is sent twice (src/modules/model-editor/view/hooks/useOpenView.ts:127-129).
- VSUM creation errors are not awaited or handled in the picker: the dialog closes before the request completes (src/modules/model-editor/view/components/management/OpenViewModal.tsx:204-207).
- After deleting a VSUM, closing the view sends a view-close request for a view of the deleted VSUM; the server has already closed the VSUM's views when deleting it (backend VsumManager.java:91-92), ignores unknown view ids and returns 200 (backend ViewManager.java:59-63) *(Cross-checked 2026-11-23 against backend 06856f2.)* (src/modules/model-editor/view/components/management/UpdateVsumModal.tsx:50-55, ModelManagerPage.tsx:218).
- Deleting the "VitruvServerVsum" entry is not supported by the server (backend VitruvServerStrategyImpl.java:86-89); the failure is shown as an error notification (resulting HTTP status not verified) (src/modules/model-editor/infra/vitruvius-client-impl.ts:17-25).
- The create-VSUM dialog does not reset its fields after creating (src/modules/model-editor/view/components/management/CreateVsumModal.tsx:32-40).
- The remembered view configuration is not tied to the signed-in user: signing out removes only the token keys, so the next user in the same browser gets the previous user's view restored (src/modules/model-editor/view/hooks/useViewConfigCache.ts:19, src/modules/auth/utils/token-storage.ts:3-42).
- Selecting VSUMs or view types in quick succession is neither cancelled nor ordered, and the previous view types stay visible until the new ones arrive (src/modules/model-editor/view/hooks/useOpenView.ts:57-72). (Derived from code, not run:) in development builds React StrictMode runs the start-up effect twice and the restore path does not check the cancellation flag, so two selectors and two views may be opened (src/main.tsx:41, src/modules/model-editor/view/hooks/useOpenView.ts:177-185).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST show the view picker whenever no view is open (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:206-212).
- **FR-002**: System MUST list all VSUMs from the server, prepending the "VitruvServerVsum" entry when the server reports it available; the backend recognises the fixed id `00000000-0000-0000-0000-000000000001` as the external Vitruv-server VSUM and routes its requests to the Vitruv server (src/modules/model-editor/view/hooks/useVsumApi.ts:52-60, src/modules/model-editor/view/hooks/load-vitruv-server-vsum.ts:11-36; backend VitruvServerIdsManager.java:17-19, UseCasesStrategySelectorImpl.java:37-55).
- **FR-003**: System MUST load and show the view types of a selected VSUM and reset dependent selections (src/modules/model-editor/view/hooks/useOpenView.ts:57-64).
- **FR-004**: System MUST create a selector for a chosen view type and list its selectable objects by class name (src/modules/model-editor/view/hooks/useOpenView.ts:66-72, src/modules/model-editor/view/components/management/OpenViewModal.tsx:133-168).
- **FR-005**: System MUST support single-object selection (immediate open) or multi-object selection with an "Open View" button, depending on configuration `VITE_ALLOW_MULTIPLE_SELECTED_OBJECTS`; multi-selection is enabled in the shipped `.env` and disabled when the variable is unset (src/modules/model-editor/view/components/management/OpenViewModal.tsx:72-84, 157-165, src/base.ts:37-39, .env:3, src/common/utils/string-utils.ts:53).
- **FR-006**: System MUST open a view on the server for the VSUM, selector and selected object ids, load the VSUM's metamodel class structure, and present the returned resources (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:113-137, src/modules/model-editor/view/hooks/useViewLogic.ts:60-64).
- **FR-007**: System MUST remember the last confirmed view selection as (VSUM id, view type, selected object class names) in browser storage (key `cached-view-config`); it is stored when the selection is confirmed, before the server opens the view (src/modules/model-editor/view/hooks/useOpenView.ts:90-96, src/modules/model-editor/view/hooks/useViewConfigCache.ts:18-34).
- **FR-008**: System MUST, when a remembered configuration exists, reopen it automatically. If any part no longer resolves or a request fails while resolving it, the system clears the configuration and switches to the picker without loading VSUMs or metamodels, so the picker stays empty until reload; failures after the hand-over to view opening are not handled and leave the loading screen in place with the configuration kept (src/modules/model-editor/view/hooks/useOpenView.ts:102-144, 172-214) [NEEDS CLARIFICATION: should a failed restore show the fully loaded picker, as the no-configuration path does?].
- **FR-009**: Users MUST be able to create a VSUM with name, description and a metamodel from the server's metamodel list; a whitespace-only name or missing metamodel is ignored without feedback; the name is sent untrimmed (src/modules/model-editor/view/components/management/CreateVsumModal.tsx:31-100, 36-40, src/modules/model-editor/view/hooks/useOpenView.ts:165-170).
- **FR-010**: System MUST, after creating a VSUM, reload the VSUM list and select the new VSUM (src/modules/model-editor/view/hooks/useOpenView.ts:165-170).
- **FR-011**: System MUST show the open VSUM's name as a clickable chip that opens the VSUM info dialog (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:269-280).
- **FR-012**: Users MUST be able to update the VSUM name (trimmed, non-empty) and description (src/modules/model-editor/view/components/management/UpdateVsumModal.tsx:59-68, src/modules/model-editor/view/hooks/useVsumApi.ts:37-46).
- **FR-013**: Users MUST be able to delete the current VSUM after confirmation, which then closes the view as in FR-014 (src/modules/model-editor/view/components/management/UpdateVsumModal.tsx:45-57, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:186-189, 218).
- **FR-014**: Users MUST be able to close the current view after confirmation; closing releases the server view, clears the remembered configuration and reloads the page. Unsaved local edits are discarded without a specific warning; if the close request fails, the view stays open and the configuration is kept (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:177-189, 319-334, src/modules/model-editor/view/hooks/useViewLogic.ts:101-109).
- **FR-015**: System MUST show every failed Vitruvius request (status ≥ 400 or network failure) as an error notification with the response body (HTTP errors) or the error message (network failures); the latest notification replaces any earlier one (src/modules/model-editor/infra/vitruvius-client-impl.ts:13-28, src/common/systems/notification/NotificationProvider.tsx:19-48, 25-28).
- **FR-016**: System MUST derive the Vitruvius server base URL from configuration; an unset value or `auto` resolves to the current page protocol and host on port 8000 with path `/api`, or to `http://localhost:8000/api` outside a browser (src/base.ts:9-26).
- **FR-017**: *Withdrawn as a requirement* (2026-11-24): it described unused client code, not required behaviour; the content moved to Assumptions.

### Key Entities

- **VSUM**: id, name, description, metamodel name.
- **Metamodel**: name (string) of a VSUM type; provides class packages (ecore models) used to interpret view content.
- **View type**: name within a VSUM.
- **Selector**: id plus selectable objects (`_id`, class name) for a view type.
- **View**: id plus resource set (list of resources with URI and content tree).
- **Remembered view configuration**: VSUM id, view type, selected object class names.

## Backend Interface (as used)

Base URL: `VITRUVIUS_SERVER_BASE_URL` (configured, or `<page-protocol>//<page-host>:8000/api` when unset or `auto`) (src/base.ts:9-26). No authentication header is sent.

| Method | Path | Request | Response | Source |
|---|---|---|---|---|
| GET | `/v1/metamodels` | – | `string[]` metamodel names | src/modules/model-editor/view/hooks/useVsumApi.ts:20-24 |
| GET | `/v1/vsums` | – | `VsumDto[] {id, metamodelName, name, description}` | src/modules/model-editor/view/hooks/useVsumApi.ts:52-55 |
| GET | `/v1/vitruv-server` | – | `{isAvailable: boolean|"true"}`, status 200 expected | src/modules/model-editor/view/hooks/load-vitruv-server-vsum.ts:25-32 |
| POST | `/v1/vsums` | JSON `{metamodelName, name, description}` | `VsumDto` | src/modules/model-editor/view/hooks/useVsumApi.ts:26-35 |
| PUT | `/v1/vsums/{vsumId}` | JSON `{name, description}` | `VsumDto` | src/modules/model-editor/view/hooks/useVsumApi.ts:37-46 |
| DELETE | `/v1/vsums/{vsumId}` | – | (ignored); not supported for the VitruvServerVsum id (backend VitruvServerStrategyImpl.java:86-89) | src/modules/model-editor/view/hooks/useVsumApi.ts:48-50 |
| GET | `/v1/vsums/{vsumId}/view-types` | – | `string[]` view type names | src/modules/model-editor/view/hooks/useVsumApi.ts:62-66 |
| POST | `/v1/vsums/{vsumId}/view-types/{viewTypeName}/selectors` | no body | `SelectorDto {id, selectableObjects: [{_id, eClass}]}` | src/modules/model-editor/view/hooks/useVsumApi.ts:68-76 |
| GET | `/v1/metamodels/{metamodelName}/ecore-models` | – | `ApiEcoreModelPackage[]` (EMF JSON packages) | src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:118-121 |
| POST | `/v1/views` | JSON `{vsumId, selectorId, selectedObjectIds: string[]}` | `{id, resourceSet: [{uri, content: {eClass, _id, …}}]}`; 409 while the VSUM has an open inconsistency; the server closes the VSUM's other open views and removes the selector (backend InternalViewStrategyImpl.java:80-92) | src/modules/model-editor/view/hooks/useViewApi.ts:18-27 |
| DELETE | `/v1/views/{viewId}` | – | (ignored) | src/modules/model-editor/view/hooks/useViewApi.ts:45-47 |
| PUT | `/v1/views/{viewId}` | JSON resource set | (ignored) — **unused in UI** | src/modules/model-editor/view/hooks/useViewApi.ts:29-35 |
| POST | `/v1/views/{viewId}/apply-update` | no body | resource set — **unused in UI** | src/modules/model-editor/view/hooks/useViewApi.ts:37-43 |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After a reload, the user reaches the previously open view without using the picker whenever the remembered VSUM, view type and object classes still resolve and opening succeeds; in all other cases no view is opened from the remembered configuration (src/modules/model-editor/view/hooks/useOpenView.ts:102-144).
- **SC-002**: Every failed server request is visible to the user as an error notification carrying the server's response body or the network error text; the most recent failure replaces an earlier notification (src/modules/model-editor/infra/vitruvius-client-impl.ts:13-28, src/common/systems/notification/NotificationProvider.tsx:25-28; the error callback for status 400 and a network failure is tested in `vitruvius-client-impl.test.ts:28-42`; since main f6949ec `NotificationProvider.test.tsx` covers showing and dismissing a notification, the wiring from the client to the notification is untested).
- **SC-003**: DRAFT – proposed target: a user opens a view on an existing VSUM in at most 3 selections (VSUM, view type, object), plus the "Open View" click when multi-selection is enabled (the shipped default, .env:3), and under 30 seconds.
- **SC-004**: DRAFT – proposed target: reload returns to the previously open view in 100 % of cases where the server state is unchanged. Known deviation of the as-built code: if the user selected a non-first object of a class, or several objects of one class, restore opens the first object of that class instead (src/modules/model-editor/view/hooks/useOpenView.ts:127-129).

## Assumptions

- The Vitruvius server is reachable from the browser (CORS permitted) at the configured base URL.
- A single view is open per browser tab at a time. The server keeps at most one open view per VSUM: opening a view, from any tab or user, closes the VSUM's other open views, and each selector can be used for one open only (backend InternalViewStrategyImpl.java:86-92).
- The client contains an unused direct-commit operation (`PUT /v1/views/{id}`, replaces the view content) and an unused synchronous update operation (`POST /v1/views/{id}/apply-update`); moved here from FR-017 [NEEDS CLARIFICATION: are they still part of the intended API, or can they be removed?] (src/modules/model-editor/view/hooks/useViewApi.ts:29-43).
- The page reload after closing a view is an accepted way to reset client state (src/modules/model-editor/view/hooks/useViewLogic.ts:108).
