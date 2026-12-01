# Feature Specification: Model Editor (Tree, Property Editing, Validation, Diagram Preview)

**Feature Branch**: `003-model-editor` (none created)

**Created**: 2026-11-23

**Status**: Extracted (as-built)

**Input**: "Extracted from code at commit 08b90a7"

> **Revised 2026-11-24** after an independent review against the code at 08b90a7: corrected the validation and error-marking claims (cleared text fields, boolean choice input, per-property ancestor markers), stated the supported Ecore type subset and the payload value format, added delete and add-refusal edge cases, marked constant success criteria and corrected overstated or false test claims.

> **Updated 2026-12-01** to frontend main f6949ec and PR #5: the multi-value dialog no longer discards unsaved items when the editor re-renders.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Browse the model and edit element properties (Priority: P1)

With a view open, the user sees a four-panel workspace: the model as a tree, the metamodel as a tree, a property editor for the selected model element, and a class-diagram preview of that element. Selecting an element in the model tree shows its attributes and simple references as a name/value table that can be edited in place. Edits are kept locally until the user starts an update (see feature 004).

**Why this priority**: Editing model content is the core purpose of the editor.

**Independent Test**: Open a view, select an element, change a text attribute, verify the value changes in the table and the diagram, and that "Update" becomes enabled.

**Acceptance Scenarios**:

1. **Given** an open view, **When** the editor is shown, **Then** the "Model" panel shows the resources as a tree labelled "`<name> : <Type> = <value>`" (name/value parts only if present) and the "Metamodel" panel shows packages, classes, attributes, references and literals with type icons.
2. **Given** no element selected, **Then** the property panel shows "No resource selected".
3. **Given** an element is selected, **Then** each attribute and simple reference is listed with its name and type, multi-valued properties with multiplicity `[min;max]` where a lower bound of 0 and an unbounded upper bound are left out (e.g. `EString[]` for 0..*, `EString[1;]` for 1..*), and an input chosen by whether options exist: a choice (single or multi-valued) for enumerations, booleans (`true`/`false`) and all references, even when no candidate exists; otherwise free text (single or multi-valued) with a "…" dialog (src/modules/model-editor/helpers/display-helpers.ts:67-75, src/modules/model-editor/view/components/editor/inputs/PropertyInput.tsx:79-139, src/modules/model-editor/view/components/editor/Editor.tsx:92-95, 203-218, src/modules/model-editor/types/structured-ecore-model.ts:55-59).
4. **Given** a property marked not changeable, derived or unsettable in the metamodel, **Then** its input is disabled.
5. **Given** the user changes a value, **Then** the value is stored in the local model immediately, the "Update" button becomes enabled if the previous edit succeeded (see Edge Cases), and validation messages are shown under the input (src/modules/model-editor/view/hooks/useViewLogic.ts:122-129).
6. **Given** a selected element that has never been sent to the server, **Then** the property panel header reads "This instance is not commit yet." instead of the element path.
7. **Given** a reference property whose candidate targets include elements not yet sent to the server, **Then** those candidates are not offered and the warning "There are uncommitted instances that will only become available once committed." is shown.
8. **Given** the page is reloaded, **Then** the previously selected element (by id) and the panel sizes are restored.

*Test coverage*: An attribute edit with a valid value and clearing a simple reference are covered by `src/modules/model-editor/state/edit-view-reducer.test.ts` (EDIT_ATTRIBUTE, EDIT_SIMPLE_REFERENCE; edit-view-reducer.test.ts:36-112); setting a reference target and the validation/error path of edits are untested. Tree building by `useTreeNodes.test.ts`, `resources-structured-to-tree-converter.test.ts`, `ecore-model-tree-converter.test.ts`; conversions by `ecore-model-api-to-structured-converter.test.ts`, `resources-api-to-structured-converter.test.ts`, `resources-structured-to-api-converter.test.ts`. UI components (Editor, PropertyInput, inputs) have no tests, except the multi-value dialog since main f6949ec (`ArraySimpleInputModal.test.tsx`: edits survive a re-render, reopening starts from the current value). *Note on test claims*: `resources-structured-to-tree-converter.test.ts`, `useTreeNodes.test.ts` and `resources-structured-to-mermaid-converter.test.ts` are marked as AI-generated and only lightly reviewed; they pin current behaviour, not requirements (header comment, lines 1-2 of each file).

---

### User Story 2 - Add and remove contained elements (Priority: P1)

Each tree node with at least one creatable child type offers a "+" menu of "`<containment reference> : <Type>`" entries for every instantiable type that fits a containment reference (src/common/components/CustomTreeView.tsx:267-272). Choosing one creates an empty child element. The selected element can be deleted via the property panel menu.

**Why this priority**: Structural changes (creating tasks, entities, links…) are what typically triggers consistency propagation.

**Independent Test**: Add a child via the tree node menu, verify it appears with an empty value set; delete it via the panel menu and verify it disappears.

**Acceptance Scenarios**:

1. **Given** a tree node, **When** its menu is opened, **Then** one entry per (containment reference, instantiable sub-type) is listed; abstract types and interfaces are excluded.
2. **Given** a single-valued containment that is already set, or a multi-valued containment that has reached its maximum, **Then** the corresponding entries are disabled.
3. **Given** an enabled entry, **When** chosen, **Then** a new child of that type with all properties unset is appended under the owner; if the containment is multi-valued with a lower bound of 2 or more and would still be below it, the child is not added (see Edge Cases) (src/modules/model-editor/state/edit-view-reducer.ts:157-171, src/modules/model-editor/converter/resources-structured-to-tree-converter.ts:49).
4. **Given** a selected child element, **When** the user chooses the delete entry in the property panel menu, **Then** it is removed from its parent unless removal would go below the reference's minimum multiplicity, in which case nothing happens.

*Test coverage*: ADD_CONTAINMENT_REFERENCE (multi-valued, input errors ignored) and REMOVE_CONTAINMENT_REFERENCE (optional single-valued child) covered by `edit-view-reducer.test.ts:114-223`; the minimum-multiplicity refusal of scenario 4, the unset properties and the local id of a new child are untested. Disabled entries for full references and abstract-type filtering by `resources-structured-to-tree-converter.test.ts` (AI-generated, see note in User Story 1).

---

### User Story 3 - See validation problems before updating (Priority: P2)

Values are validated against the metamodel's data types and multiplicities. Problems are shown per property (red = reject, orange = warning), the affected element and all its ancestors are marked in the tree (always in red, also for warnings; markers are tracked per property, see FR-015), and the Update button turns red (src/modules/model-editor/converter/resources-structured-to-tree-converter.ts:64). Updating with problems requires confirmation.

**Why this priority**: Prevents sending model states that will most likely fail on the server.

**Independent Test**: Enter "abc" into an integer attribute, verify the error message, the red tree marker and the confirmation dialog on Update.

**Acceptance Scenarios**:

1. **Given** a boolean attribute, **Then** it is edited by choosing `true` or `false`; the rule message "Expected boolean ("true" or "false"), got "…"." exists only in the validation rules (FR-013) and cannot be triggered through the editor (src/modules/model-editor/types/structured-ecore-model.ts:55-59, src/modules/model-editor/view/components/editor/inputs/PropertyInput.tsx:94-114, src/modules/model-editor/state/input-checker/type-checker.ts:84-94).
2. **Given** an integer type (byte, short, int, long), **When** a non-integer or out-of-range value is entered, **Then** an "Expected … integer" or "… out of range [min, max]" message is shown.
3. **Given** a multi-valued property, **When** it has fewer than min or more than max items, **Then** a warning is shown; **When** it has duplicates and must be unique, **Then** a reject message is shown.
4. **Given** a mandatory single-valued property edited with a choice input (enumeration, boolean, reference), **When** it is cleared, **Then** "`<name>` must not be null." is shown. Clearing a free-text input stores the empty string, which passes validation and is sent to the server as `""` (src/modules/model-editor/view/components/editor/inputs/helper/SingleSimpleInput.tsx:22, SingleOptionsInput.tsx:36, src/modules/model-editor/state/input-checker/check-input.ts:60-65, type-checker.ts:28-30, src/modules/model-editor/converter/resources-structured-to-api-converter.ts:44-48).
5. **Given** any element has validation problems, **When** the user clicks "Update", **Then** a dialog "There are inputs that will most likely lead to errors. Do you want to proceed?" appears with an "Update" confirm action.

*Test coverage*: Type rules for boolean, byte, float and unknown types by `src/modules/model-editor/state/input-checker/type-checker.test.ts:21-112`, with messages asserted only as any string; the char, short, int, long, big-integer, double and big-decimal rules are untested. Multiplicity/uniqueness/null rules by `check-input.test.ts` (nil checks mocked, check-input.test.ts:7-10). The tree test "marks resources with property errors" only checks that a pre-set problem list colours the node (`resources-structured-to-tree-converter.test.ts:139-145`, AI-generated, see note in User Story 1); marking of ancestors (edit-view-reducer.ts:225-250) and the confirmation dialog are untested.

---

### User Story 4 - Preview the selected element as a class diagram (Priority: P3)

The fourth panel renders the selected element, its attribute values and everything reachable through its references and containments as a class diagram that can be zoomed and panned.

**Why this priority**: Visual aid; editing works without it.

**Independent Test**: Select an element with children, verify boxes for the element and its children with containment (`*--`) and reference (`-->`) edges.

**Acceptance Scenarios**:

1. **Given** a selected element, **Then** a diagram is shown with one box per reachable element titled "`<name> : <Type>`" (a name longer than 20 graphemes is cut to 20 followed by "…"; the type is not cut) listing "`attribute : Type = value`" (values cut the same way, `null` when unset) (src/modules/model-editor/converter/resources-structured-to-mermaid-converter.ts:24, src/modules/model-editor/helpers/display-helpers.ts:33-39, src/common/utils/string-utils.ts:31-40).
2. **Given** the diagram, **Then** the user can zoom (0.25×–8×) with the mouse wheel, double-click or on-screen controls and pan by dragging; zoom and pan are kept when the diagram is re-rendered after an edit.
3. **Given** the diagram cannot be rendered, **Then** the diagram source and the error message are shown as text.
4. **Given** the system colour scheme is dark, **Then** the diagram uses a dark theme.

*Test coverage*: Diagram source generation by `resources-structured-to-mermaid-converter.test.ts` (AI-generated, see note in User Story 1); the 20-grapheme limit is untested (the only truncation test calls the label helper with a limit of 10, resources-structured-to-mermaid-converter.test.ts:94-98); rendering and zoom are untested.

---

### Edge Cases

- All in-place inputs store the value even when validation fails (they pass "ignore errors"), so invalid values reach the local model and are only gated by the Update confirmation (src/modules/model-editor/view/components/editor/inputs/helper/SingleSimpleInput.tsx:22, SingleOptionsInput.tsx:36, ArraySimpleInput.tsx:29, ArrayOptionsInput.tsx:36-41).
- The "Update"-enabled flag and the return value of an edit are derived from the previous edit's success state, not the current one [NEEDS CLARIFICATION: intended semantics of `success`; currently a stale value] (src/modules/model-editor/view/hooks/useViewLogic.ts:122-129).
- Root resources cannot be deleted via the panel menu; the delete action only searches containment children and silently does nothing for roots (src/modules/model-editor/state/edit-view-reducer.ts:178-223).
- Deletion refused because of minimum multiplicity gives no feedback (src/modules/model-editor/state/edit-view-reducer.ts:202, 213).
- The single-value detail dialog ("…" button) does not close after "Submit"; the multi-value dialog closes only if the edit reports success (src/modules/model-editor/view/components/editor/inputs/helper/SingleSimpleInputModal.tsx:35-37, ArraySimpleInputModal.tsx:96-105).
- The multi-value dialog starts from the stored value each time it opens; unsaved items, the draft and the item being edited survive re-renders of the editor until "Submit" or closing. At 08b90a7 every re-render reset them, because the property panel passes a new array on each render (main f6949ec: src/modules/model-editor/view/components/editor/inputs/helper/ArraySimpleInputModal.tsx:57-70).
- All type checks accept the empty string and skip non-string values (for example numbers or booleans loaded from the server), so such values are never type-validated; the checks also match only the exact Ecore primitive type ids, not boxed or custom data types (src/modules/model-editor/state/input-checker/type-checker.ts:28-34, 36-81).
- Ancestor problem markers are tracked per property id (class-qualified), not per element: fixing one of several same-class siblings removes the marker from their shared ancestors although the other sibling still has the problem, so the Update button loses its red colour and no confirmation is asked; deleting an element with problems leaves its markers on the ancestors, so the red colour and the confirmation persist (src/modules/model-editor/converter/ecore-model-api-to-structured-converter.ts:196, src/modules/model-editor/state/edit-view-reducer.ts:178-181, 225-250, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:76-79) [NEEDS CLARIFICATION: see FR-015].
- Adding a child to a multi-valued containment whose count would stay below a lower bound of 2 or more is refused without feedback; the owner and its ancestors are marked as having a problem on that containment, which the property table does not show (src/modules/model-editor/converter/resources-structured-to-tree-converter.ts:49, src/modules/model-editor/state/edit-view-reducer.ts:157-171, src/modules/model-editor/view/components/editor/Editor.tsx:75-112) [NEEDS CLARIFICATION: should additions below the lower bound be allowed?].
- Deleting an element neither clears simple references to it (committed targets are still sent as `$ref`) nor the selection: the property panel shows "No resource selected" while its delete menu stays available (src/modules/model-editor/state/edit-view-reducer.ts:178-181, src/modules/model-editor/converter/resources-structured-to-api-converter.ts:58-69, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:380-381) [NEEDS CLARIFICATION: should references to a deleted element be removed?].
- (Derived from code, not run:) the metamodel tree lists one ecore model per resource of the view; if two resources belong to the same package, the tree receives duplicate item ids, which the tree component rejects with an error, so the global error page is shown (src/modules/model-editor/state/manage-view-reducer.ts:27-38, src/modules/model-editor/view/hooks/useTreeNodes.ts:20-28; `checkId` in node_modules/@mui/x-tree-view/internals/plugins/items/utils.mjs) [NEEDS CLARIFICATION: can a view contain several resources of one metamodel?].
- The delete menu entry is labelled in German ("Löschen") while the rest of the UI is English (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:399).
- A debug `console.log` prints every single input value on render (src/modules/model-editor/view/components/editor/inputs/PropertyInput.tsx:72).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST arrange the editor in four resizable panels (model tree, metamodel tree, property editor, diagram) and persist the panel sizes in browser storage (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:338-426, src/modules/model-editor/view/components/editor/ResizableGrid.tsx:20, 39-56).
- **FR-002**: System MUST show the view's resources as a tree with labels combining name (first of `name`, `title`, `label`, `header`, `heading`, `caption`), type and `value` attribute (src/modules/model-editor/converter/resources-structured-to-tree-converter.ts:23-66, src/modules/model-editor/helpers/display-helpers.ts:14-23, 77-95).
- **FR-003**: System MUST show the metamodel as a tree with distinct icons for packages, classes, attributes, references and literals (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:351-364, src/modules/model-editor/converter/ecore-model-tree-converter.ts).
- **FR-004**: System MUST remember the selected element id across reloads (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:105-111).
- **FR-005**: System MUST show, for the selected element, a table of attributes and simple references with name, type and multiplicity, or "No resource selected" (src/modules/model-editor/view/components/editor/Editor.tsx:65-135, src/modules/model-editor/view/components/editor/EditorWrapper.tsx:22-40, src/modules/model-editor/helpers/display-helpers.ts:67-75).
- **FR-006**: System MUST choose the input kind by multiplicity and by whether the property has options: enumeration literals (including `true`/`false` for EBoolean) or, for every simple reference, its list of reference targets (a choice input even when the list is empty); properties without options get free-text inputs with an extended editing dialog (src/modules/model-editor/view/components/editor/inputs/PropertyInput.tsx:79-139, src/modules/model-editor/view/components/editor/Editor.tsx:92-95, 203-218, src/modules/model-editor/types/structured-ecore-model.ts:55-59).
- **FR-007**: System MUST disable inputs for properties that are not changeable, derived or unsettable [NEEDS CLARIFICATION: in EMF "unsettable" does not mean read-only; is disabling unsettable features intended?] (src/modules/model-editor/converter/ecore-model-api-to-structured-converter.ts:201-205, 280-297, src/modules/model-editor/view/components/editor/Editor.tsx:80).
- **FR-008**: System MUST offer as reference targets only elements of compatible types that already exist on the server and warn when uncommitted candidates exist (src/modules/model-editor/view/components/editor/Editor.tsx:153-219).
- **FR-009**: System MUST apply each accepted edit to the local model immediately: in-place inputs always accept (values are stored even when validation fails), tree additions only when valid; the view is marked as changed only if the previous edit succeeded (see Edge Cases) (src/modules/model-editor/state/edit-view-reducer.ts:29-98, 40-45, 159-164, src/modules/model-editor/view/hooks/useViewLogic.ts:122-129).
- **FR-010**: System MUST offer, per tree node, creation of a child for every instantiable sub-type of each containment reference, disabled when the reference is full (src/modules/model-editor/converter/resources-structured-to-tree-converter.ts:27-53, src/modules/model-editor/converter/ecore-model-api-to-structured-converter.ts:134-135).
- **FR-011**: System MUST create new children with a random 64-character local id and all properties unset, marked as not yet committed (src/modules/model-editor/state/edit-view-reducer.ts:100-176).
- **FR-012**: Users MUST be able to delete the selected contained element; deletion is skipped when it would violate the minimum multiplicity (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:380-405, src/modules/model-editor/state/edit-view-reducer.ts:178-223).
- **FR-013**: System MUST validate values: boolean, char (length 1), byte/short/int/long ranges, big integer, float/double (finite, in range), big decimal; the checks match only these exact Ecore primitive type ids, apply only to string values and accept the empty string (src/modules/model-editor/state/input-checker/type-checker.ts:22-82, 28-34).
- **FR-014**: System MUST validate multiplicities: below-min and above-max item counts as warnings, duplicates in unique properties and null in mandatory single-valued properties as rejections; the empty string left by clearing a free-text input does not count as null (src/modules/model-editor/state/input-checker/check-input.ts:14-72, src/common/utils/nil-utils.ts:11-13).
- **FR-015**: System MUST mark elements with problems, and all their ancestors, in the model tree (always in red) and colour the Update button red while any root carries a marker. Ancestor markers are tracked per property id (class-qualified), not per element, so they can be removed while a same-class sibling still has the problem and are kept after an element with problems is deleted (src/modules/model-editor/state/edit-view-reducer.ts:178-181, 225-250, src/modules/model-editor/converter/ecore-model-api-to-structured-converter.ts:196, src/modules/model-editor/converter/resources-structured-to-tree-converter.ts:64, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:76-79, 307-317) [NEEDS CLARIFICATION: should problems be tracked per element so that the Update colour and the confirmation reflect every remaining problem?].
- **FR-016**: System MUST ask for confirmation before updating while any root carries a problem marker (see FR-015) (src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:76-79, 139-163).
- **FR-017**: System MUST render the selected element and all elements reachable via references/containments as a class diagram with containment and reference edges and truncated labels (src/modules/model-editor/converter/resources-structured-to-mermaid-converter.ts:24, 35-126).
- **FR-018**: System MUST allow zooming 0.25×–8× and panning of the diagram and keep zoom/pan across re-renders, using the dark diagram theme in dark mode and strict diagram security (src/modules/model-editor/view/components/editor/Mermaid.tsx:39-46, 58-100).
- **FR-019**: System MUST show the diagram source plus error message when rendering fails (src/modules/model-editor/view/components/editor/Mermaid.tsx:101-107).
- **FR-020**: System MUST follow the operating system's light/dark preference for the whole UI (src/main.tsx:8-36).

### Key Entities

- **Structured resource (model element)**: local id, type, attributes, simple references, containment references, server identity (`_id`, URI, class) if committed, parent id, list of properties with errors.
- **Property info**: name, type, min/max items, multi-valued flag, unique flag, not-editable flag, inherited flag.
- **Metamodel class**: id, name, attributes, references, containments, sub-types, instantiable flag, enumeration literals.
- **Input problem**: message and severity (`reject` or `warn`).

## Backend Interface (as used)

This feature only consumes data loaded by feature 002 (`POST /v1/views`, `GET /v1/metamodels/{metamodelName}/ecore-models`) and produces the resource set sent by feature 004. No additional endpoints are called. The resource set it produces has the shape `[{uri, content}]` where `content` is `{_id, eClass?}` for committed elements or `{eClass: <type id>}` for new ones, attributes by name, simple references as `{eClass, $ref}` (only committed targets), and nested containments (src/modules/model-editor/converter/resources-structured-to-api-converter.ts:7-81). Attribute values are sent as stored: strings as entered (e.g. `"42"`, `"true"`) or the JSON values originally received; a cleared free-text value is sent as `""`. In a reference, `eClass` is the target's full type id and `$ref` its server `_id`; a reference to an uncommitted target becomes `undefined`, which is dropped for single-valued references and serialized as `null` inside multi-valued arrays (src/modules/model-editor/converter/resources-structured-to-api-converter.ts:44-48, 58-69).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** (implementation constant): Integer validation uses exact ranges: byte [-128, 127], short [-32768, 32767], int [-2147483648, 2147483647], long [-9223372036854775808, 9223372036854775807]; float magnitude ≤ 3.4028235e38 (src/modules/model-editor/state/input-checker/type-checker.ts:43-65; only the byte upper bound and the float range are tested, `type-checker.test.ts:58-98`).
- **SC-002** (implementation constant): Diagram names and attribute values longer than 20 graphemes are cut to 20 followed by "…"; type names are not cut (src/modules/model-editor/converter/resources-structured-to-mermaid-converter.ts:24, src/common/utils/string-utils.ts:31-40; no test covers the 20-grapheme limit).
- **SC-003** (implementation constant): Diagram zoom is bounded to 0.25×–8× (src/modules/model-editor/view/components/editor/Mermaid.tsx:88-89).
- **SC-004**: DRAFT – proposed target: a validation message appears within the same interaction that entered the invalid value (no extra click).
- **SC-005**: DRAFT – proposed target: users can add a child element in at most 2 clicks from the tree.

## Assumptions

- The metamodel delivered by the server is complete enough to type every resource root and property; otherwise opening fails (see feature 002).
- Supported feature types are the Ecore primitives EString, EBoolean, EChar, EByte, EShort, EInt, ELong, EBigInteger, EFloat, EDouble, EBigDecimal and classifiers of the same package (src/modules/model-editor/converter/ecore-model-api-to-structured-converter.ts:197-198, src/modules/model-editor/types/structured-ecore-model.ts:50-96). (Derived from code, not run:) any other data type (e.g. EDate, EIntegerObject) leaves the feature without a type, and building the metamodel tree then fails while rendering, so the global error page is shown (src/modules/model-editor/helpers/display-helpers.ts:67-75, src/modules/model-editor/converter/ecore-model-tree-converter.ts:61); a feature type that is neither an `ecore:EDataType` nor a same-package reference throws "Unknown type" while the metamodel is converted, so the view is not opened (src/modules/model-editor/converter/ecore-model-api-to-structured-converter.ts:235-243, src/modules/model-editor/view/components/editor/ModelManagerPage.tsx:123-125) [NEEDS CLARIFICATION: which metamodel subset must the editor support?].
- Changes are only persisted on the server through the async update of feature 004; there is no autosave. Unsaved local edits are lost on any page reload, including the reloads the app triggers itself, without a warning; new elements have random local ids, so their selection cannot be restored after a reload (src/modules/model-editor/state/edit-view-reducer.ts:123, src/modules/model-editor/view/hooks/useViewLogic.ts:82, 108).
- The diagram is a read-only preview; editing happens in the table and tree only.
