# Feature Specification: Inconsistency Visualization (Model Snapshot, Highlighting, Correspondences)

**Feature Branch**: `006-inconsistency-visualization` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: corrected the tree highlight (FR-007), two out-of-range citations, the snapshot source and the contradiction between "no guessing" and the placeholder entity, replaced the highlight rules by an ordered rule list, added server-side enrichment, error notifications and selection details, and narrowed overstated test claims.

> **Updated 2026-12-01** to frontend main f6949ec and PR #5: the snapshot caption is cleared while another item loads, and the tab is partly tested.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the model state an inconsistency refers to (Priority: P1)

On the Hub's "Visualization" tab the user sees the model returned by the server's snapshot endpoint: for an open inconsistency whose task is still alive, the resource set committed when propagation started, else the live parked view, else the snapshot captured at park time, else the latest saved view update of the VSUM (the server's note naming the source is not displayed) (backend modules/vsums/usecases/InconsistencyUseCases.java:214-297). It is shown as a compact read-only tree ("Model overview") on the left and a class diagram of all resources in the middle, with the metamodel and view type named above.

**Why this priority**: Deciding how to resolve an inconsistency requires seeing the affected model.

**Independent Test**: Select a parked inconsistency, open "Visualization", verify tree and diagram show the snapshot's elements.

**Acceptance Scenarios**:

1. **Given** the Visualization tab, **When** it loads, **Then** "Loading model snapshot…" is shown until the snapshot and the metamodel are loaded.
2. **Given** a snapshot, **Then** the tree is fully expanded and the diagram shows all resources; the caption reads "`<metamodel>` · view `<view type>`".
3. **Given** the snapshot lacks a metamodel name, is not a list, contains no resources, has an entry without `content.eClass` or a root type not found in the metamodel, **Then** an error text is shown ("VSUM metamodel name is missing on the snapshot", "Model snapshot is not a resource array", "Model snapshot contains no resources", "Resource set entry is missing content.eClass", "Could not find ecore model for root type `<type>`"); invalid JSON and failed requests show the parser's or server's error text (e.g. HTTP 404 "No model snapshot for VSUM …"), and a failed request is also shown as an error notification by the client (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:87-108, 126-129, src/modules/inconsistency-hub/helpers/model-snapshot-helpers.ts:5-27, src/modules/model-editor/infra/vitruvius-client-impl.ts:17-26, backend modules/vsums/usecases/InconsistencyUseCases.java:267-297).
4. **Given** the diagram, **Then** the user can zoom with the mouse wheel (factor 0.9 or 1.1 per wheel step, 0.25×–4× of the initial fit-to-panel size) around the cursor and pan by dragging; a movement under 6 px counts as a click (src/modules/inconsistency-hub/view/components/tabs/HubMermaidDiagram.tsx:209-222, 345-361, 386-399).
5. **Given** the diagram cannot be rendered, **Then** the diagram source and the error message are shown instead (src/modules/inconsistency-hub/view/components/tabs/HubMermaidDiagram.tsx:249-255).

*Test coverage*: Snapshot parsing and metamodel matching covered by `src/modules/inconsistency-hub/helpers/model-snapshot-helpers.test.ts`; snapshot request by `inconsistency-api.test.ts` ("loads persisted model snapshot for visualization"); diagram source by `src/modules/model-editor/converter/resources-structured-to-mermaid-converter.test.ts`. Since main f6949ec, `FilesChangedTab.test.tsx` covers scenario 1, the missing-metamodel error of scenario 3, and ignoring a late snapshot after the item changed. Rendering/zoom untested.

---

### User Story 2 - Spot the element the inconsistency is about (Priority: P1)

The element(s) the inconsistency concerns are outlined in red in the diagram and highlighted in the tree, derived from the inconsistency's message.

**Why this priority**: The red highlight is the main orientation aid of the visualization.

**Independent Test**: Park an inconsistency whose message names an entity in quotes; verify that entity has a red ring.

**Acceptance Scenarios**:

1. **Given** a message whose first match of "`entity|component|task|link|module '<name>'`" (single or double quotes, keyword case-insensitive) names an element of any type with that name (case-insensitive), **Then** the first such element is highlighted red (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:13, 34-37, 83-100).
2. **Given** a quoted name not present in the displayed model, **Then** nothing is highlighted (no guessing). Because the placeholder of scenario 6 is added before highlighting, this holds in the Visualization tab only where no placeholder is added; otherwise the placeholder is highlighted red (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:39-42, src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:117, 123, 177-180).
3. **Given** a message about `entity 'null'` or `component 'null'`, **Then** all unnamed Entity elements are highlighted (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:44-52, 65-67).
4. **Given** a message mentioning "speed"/"mbits", **Then** the first Link with a System ancestor is highlighted, else the only Link, else the only unnamed Link; "protocol" → the same with a Root ancestor (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:112-119, 214-243).
5. **Given** a message mentioning a type name present in the snapshot, **Then** the single instance, else the only or last unnamed instance, else (if the message contains "created", "corresponding" or "component type") the last instance of that type is highlighted, trying types in the order of FR-006 (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:121-128, 153-212).
6. **Given** a quoted name (any of the five keywords) that matches no element in a model with a Root element, at least one Entity and a Root `entities` reference, **Then** a placeholder Entity with that name, copying the other attribute values of the first Entity, is added under Root's `entities` for display only (src/modules/inconsistency-hub/helpers/inconsistency-model-enrichment.ts:14-67).

*Test coverage*: `src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.test.ts` covers scenario 1 only for the `entity` keyword with an exact-case name, scenario 2 at helper level (without enrichment), scenario 3 with a single unnamed Entity, scenario 4, and scenario 5 for a single instance and for the last of several unnamed instances; case-insensitivity, the other keywords, "last named instance" and the type ranking are untested. Scenario 6 is covered by `inconsistency-model-enrichment.test.ts` ("adds the missing entity to the entities of a top-level Root").

---

### User Story 3 - Explore correspondences between models (Priority: P2)

Clicking an element in the tree or diagram selects it (blue outline) and shows a "Correspondences" panel listing the selected element and the elements it corresponds to; clicking a linked element navigates to it.

**Why this priority**: Shows how a change in one model relates to the other, but resolution is possible without it.

**Independent Test**: Click the System element and verify the Root element is listed as correspondence; click it and verify the selection moves.

**Acceptance Scenarios**:

1. **Given** no user selection, **Then** the correspondence panel is empty and no blue outline is drawn.
2. **Given** a click on an element, **Then** it gets a blue outline (red and blue can stack) and the panel lists it plus its linked elements. The user cannot clear the selection (clicking empty diagram space starts panning, a deselect in the tree is ignored); it is reset only when the snapshot is reloaded (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:83, 318-322, src/modules/inconsistency-hub/view/components/tabs/HubMermaidDiagram.tsx:377-378, 421-427).
3. **Given** the server returns correspondences, **Then** they are mapped to snapshot elements (by URI, else class + name contained in the display name, else class) and merged with inferred ones without duplicates.
4. **Given** the server returns none or fails, **Then** inferred correspondences are used: System↔Root, Entity↔same-named Server/Device/Component, equally named Links, and exactly two unnamed Links paired.

*Test coverage*: Inference, merge and neighbour lookup covered by `src/modules/inconsistency-hub/helpers/snapshot-correspondences.test.ts`; context element mapping by `inconsistency-highlight-helpers.test.ts` (`findResourceForContextElement`); context request by `inconsistency-api.test.ts` ("loads inconsistency visualization context").

---

### Edge Cases

- Highlight and correspondence inference are heuristics specific to the demo metamodels (SystemRoot, AmaltheaAscet) based on English message keywords and type names such as `System`, `Root`, `Entity`, `Link`, `Task` [NEEDS CLARIFICATION: should the server supply the affected element ids and correspondences explicitly instead of the client inferring them from message text?] (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:12-16, 105-148, src/modules/inconsistency-hub/helpers/snapshot-correspondences.ts:13-72).
- The enrichment step shows an element that is not in the stored snapshot; the user cannot tell it apart from real elements [NEEDS CLARIFICATION: acceptable for display, or must synthetic elements be marked?] (src/modules/inconsistency-hub/helpers/inconsistency-model-enrichment.ts:6-70). The server already applies a similar enrichment to every snapshot it returns for messages of the form "`entity|component '<name>'`" (entity with only a `name`), so the client step only adds elements in the remaining cases, e.g. for the task/link/module keywords (backend modules/vsums/usecases/InconsistencyUseCases.java:324, backend modules/vsums/usecases/InconsistencyModelSnapshotEnricher.java:21-23, 39, 57-73).
- If the correspondence context cannot be loaded, a fallback context with the note "Correspondences could not be loaded." is used; the note itself is not displayed, but the client shows the server's error text as an error notification (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:154-163, src/modules/model-editor/infra/vitruvius-client-impl.ts:23-26).
- An empty converted model shows "Model snapshot is empty. Park a new inconsistency from the editor (Update → dismiss prompt with X) after rebuilding the server so the model is captured at park time." (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:238-245).
- The snapshot is reloaded whenever the inconsistency's title or message changes (e.g. when the live question replaces it) (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:142).
- When another item is selected, or its title or message changes, the snapshot and the correspondences load again, and only the newest response is shown. The tree, the caption (metamodel, view type) and the user selection are cleared while loading. At 08b90a7 the caption kept the previous item's values until the new snapshot arrived; late responses were already ignored (main f6949ec: src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:136-155, src/common/hooks/useAsyncData.ts:33-82).
- The editor's own diagram (feature 003) allows zoom up to 8×, the Hub diagram up to 4× (src/modules/model-editor/view/components/editor/Mermaid.tsx:89, src/modules/inconsistency-hub/view/components/tabs/HubMermaidDiagram.tsx:356).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST load the inconsistency's model snapshot as returned by the server (source chosen by the server, see User Story 1) and the metamodel named in it, and convert the snapshot into model elements (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:78-142, src/modules/inconsistency-hub/helpers/model-snapshot-helpers.ts:5-28, backend modules/vsums/usecases/InconsistencyUseCases.java:214-297).
- **FR-002**: System MUST show loading, error and empty states (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:221-245).
- **FR-003**: System MUST display a fully expanded read-only tree of the snapshot (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:36-53, 315-327).
- **FR-004**: System MUST render all snapshot resources as one class diagram with strict diagram security and theme following light/dark mode (src/modules/inconsistency-hub/view/components/tabs/HubMermaidDiagram.tsx:35-45, 76-85).
- **FR-005**: System MUST support cursor-centred wheel zoom between 0.25× and 4× of the initial fit-to-panel size and drag panning, distinguishing clicks from drags by a 6 px threshold (src/modules/inconsistency-hub/view/components/tabs/HubMermaidDiagram.tsx:209-222, 355-361, 386-426).
- **FR-006**: System MUST determine the inconsistency's affected element(s) from its message (or, if absent, its title), evaluated on the displayed (enriched) model, by applying these rules in order and stopping at the first that applies (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:22-256, src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:177-180):
  1. Only the first match of "`entity|component|task|link|module '<name>'`" is considered; if `<name>` is non-empty and not `null`, the first element of any type whose name equals it (case-insensitive) is the result; if no element has that name, the result is empty (lines 13, 31-42, 69-100).
  2. If the message names `entity 'null'` or `component 'null'` and unnamed Entity elements exist, all of them are the result (lines 44-52, 65-67).
  3. If the message contains "speed" or "mbits" (case-insensitive substring), the result is the first Link with a System ancestor, else the only Link, else the only unnamed Link, else empty; "protocol" works the same with a Root ancestor (lines 112-119, 214-243).
  4. Element types present in the model whose name occurs as a whole word are ranked by name length, minus 100 for Root, System, ComponentContainer and AscetModule, plus 20 for names ending in "task", plus 15 for Entity and Link; for each type in rank order, the result is its only instance, else its only or last unnamed instance, else (if the message contains "created", "corresponding" or "component type") its last instance; otherwise the next type is tried (lines 16, 121-128, 153-212).
  5. If no type gives a result and the message contains "created" or "corresponding", the result is the only or last unnamed non-container element, else the only non-container element (lines 130-145).
  6. Otherwise the result is empty (line 147).
  "Last" refers to the model traversal order.
- **FR-007**: System MUST outline affected elements in red (#ff1744) in the diagram and highlight all of them in the tree (src/modules/inconsistency-hub/helpers/mermaid-highlight-overlays.ts:7, 11-13, 166-213, src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:325-326, src/common/components/CustomTreeView.tsx:181-182).
- **FR-008**: System MUST add a display-only placeholder Entity when the message names an element (any of the five keywords) that matches no element, provided the model has a Root element with an `entities` reference and at least one Entity; the placeholder copies the other attribute values of the first Entity (src/modules/inconsistency-hub/helpers/inconsistency-model-enrichment.ts:10-70, src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:117).
- **FR-009**: Users MUST be able to select an element by clicking it in the tree or diagram; the selection is outlined in blue (#2979ff) only after an explicit click (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:75-76, 208-219, src/modules/inconsistency-hub/helpers/mermaid-highlight-overlays.ts:8, 96-164 (click hit test), 236-243 (blue frame)).
- **FR-010**: System MUST load server correspondences for the inconsistency and merge them with inferred correspondences (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:144-185, src/modules/inconsistency-hub/helpers/snapshot-correspondences.ts:13-72 (inference), 77-98 (merge), 112-145 (server mapping)).
- **FR-011**: System MUST show, for the selected element, a correspondence panel with the element and clickable linked elements (src/modules/inconsistency-hub/view/components/tabs/CorrespondencePanel.tsx:17-89, src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:197-206).
- **FR-012**: System MUST show a legend "Red = inconsistency · click an element for blue selection and correspondences · scroll to zoom · drag to pan" (src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:357-360).

### Key Entities

- **Model snapshot**: inconsistency id, VSUM id/name, metamodel name, view type name, snapshot timestamp, note, encoded resource set (JSON string of a resource list).
- **Inconsistency context**: inconsistency id, VSUM id/name, metamodel, view type, note, elements (id, display name, class name, metamodel name, URI, role, parent id), correspondences (source id, target id, labels).
- **Highlight**: primary element id and list of affected element ids.
- **Correspondence pair**: two element ids (undirected).

## Backend Interface (as used)

Base URL: `VITRUVIUS_SERVER_BASE_URL` (see feature 002). No authentication header.

| Method | Path | Request | Response | Source |
|---|---|---|---|---|
| GET | `/v1/inconsistencies/{id}/model` | – | `{inconsistencyId, vsumId, vsumName?, metamodelName?, viewTypeName?, snapshotTimestamp?, note?, encodedResourceSet: string}` | src/modules/inconsistency-hub/api/inconsistency-api.ts:96-106 |
| GET | `/v1/inconsistencies/{id}/context` | – | `{inconsistencyId, vsumId, vsumName?, metamodelName?, viewTypeName?, note?, elements: ModelElementNode[], correspondences: CorrespondenceEdge[]}` | src/modules/inconsistency-hub/api/inconsistency-api.ts:88-94 |
| GET | `/v1/metamodels/{metamodelName}/ecore-models` | – | `ApiEcoreModelPackage[]` | src/modules/inconsistency-hub/view/components/tabs/FilesChangedTab.tsx:102-108 |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: When a message names an element that is absent from the displayed model and no placeholder is added (FR-008), no element is highlighted, so users are never pointed to an unrelated element (src/modules/inconsistency-hub/helpers/inconsistency-highlight-helpers.ts:39-42; helper-level test `inconsistency-highlight-helpers.test.ts`, "does not guess when the named element is absent from the snapshot").
- **SC-002**: The correspondence panel never lists an element twice for the same pair or as corresponding to itself (src/modules/inconsistency-hub/helpers/snapshot-correspondences.ts:20-30, 88-96, 132-141; inferred pairs tested by `snapshot-correspondences.test.ts`, "does not duplicate pairs and never self-pairs").
- **SC-003**: Hub diagram zoom is bounded to 0.25×–4×; click/drag threshold 6 px (src/modules/inconsistency-hub/view/components/tabs/HubMermaidDiagram.tsx:356, 391).
- **SC-004**: DRAFT – proposed target: for the demo scenarios, the red highlight marks the element the question is about in 100 % of parked inconsistencies.

## Assumptions

- The server captures a model snapshot at park time and otherwise falls back to other sources (see User Story 1); if none is available it answers HTTP 404 (backend modules/vsums/usecases/InconsistencyUseCases.java:214-297, backend modules/vsums/usecases/PropagationTaskUseCases.java:103-118).
- The demo metamodels (SystemRoot, AmaltheaAscet) are the primary targets of the highlighting heuristics.
- The visualization is read-only; editing happens only in the editor (feature 003).
