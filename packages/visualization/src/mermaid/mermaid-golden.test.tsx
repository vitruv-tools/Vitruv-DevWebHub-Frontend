// Golden tests (spec 007 PR 7.1): pin the Mermaid source of the editor diagram and of the Hub
// diagram, and the Hub's highlight rings. Since PR 7.2 they render through `ModelGraphView`.
// The source is taken where it leaves our code, at `mermaid.render`, so PR 7.2 may change the
// path to it but not the files in `__golden__/`. Mermaid ids consist of letters and digits only:
// every resource id of the fixture contains some, so the converter derives the Mermaid id from it
// and never falls back to a random one.
// Update the files only for an intended change: `npx vitest run -u <this file>`.

import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mermaid from 'mermaid'
import svgPanZoom from 'svg-pan-zoom'
import {
    type StructuredResource,
    getAllStructuredResources,
    structuredToModelGraph,
} from '@vitruv-tools/devwebhub-model'
import { testHelperStructuredResources } from '../../../../src/test-helper/test-model/vsum/structured-resources.ts'
import { type Highlights, ModelGraphView } from '../index.ts'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))
vi.mock('svg-pan-zoom', () => ({ default: vi.fn() }))

const root = testHelperStructuredResources
const allResources = getAllStructuredResources([root])

function resourceById(id: string): StructuredResource {
    const resource = allResources.find((candidate) => candidate.id === id)
    if (!resource) throw new Error(`No resource ${id} in the test model`)
    return resource
}

/** The editor shows the element focused in the tree; this one references across the model. */
const FOCUSED_ID = '.0///@testSimpleReferences.1'
/** Two siblings whose Mermaid ids differ only in the suffix the converter adds. */
const FIRST_ROOT_ID = '.0///@testInheritance.1/@someClass01Level1s.0'
const SECOND_ROOT_ID = '.0///@testInheritance.1/@someClass01Level1s.1'
const SELECTED_ID = '.0///@testDataTypes.1'

// Given highlights, even empty ones, select the Hub's diagram.
const HUB_SCENARIOS: Record<string, Highlights> = {
    noHighlights: {},
    root: { primary: [FIRST_ROOT_ID] },
    rootsAndSelection: { primary: [FIRST_ROOT_ID, SECOND_ROOT_ID], selected: [SELECTED_ID] },
    selectedRoot: { primary: [FIRST_ROOT_ID], selected: [FIRST_ROOT_ID] },
}

type Box = { x: number; y: number; width: number; height: number }

/** Boxes of the nodes of the last mocked rendering, by group id. */
const boxes = new Map<string, Box>()

function escapeXml(text: string): string {
    return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
}

/**
 * Stands in for Mermaid: one group `classId-<Mermaid id>-<index>` per class of the source, as the
 * class diagram renders it, so the SVG depends only on the source and not on how it was made.
 */
function mermaidSvg(source: string): string {
    boxes.clear()
    const groups = [...source.matchAll(/^class (\w+)\["(.*)"\] \{$/gm)].map(
        ([, mermaidId, label], index) => {
            const groupId = `classId-${mermaidId}-${index}`
            // Disjoint boxes, so each ring encloses exactly one node.
            boxes.set(groupId, {
                x: (index % 8) * 200,
                y: Math.floor(index / 8) * 100,
                width: 150,
                height: 60,
            })
            return `<g class="node" id="${groupId}"><text class="nodeLabel">${escapeXml(label)}</text></g>`
        },
    )
    return `<svg viewBox="0 0 1600 1000">${groups.join('')}</svg>`
}

/** The node whose box contains the point; the boxes are disjoint. */
function nodeAt(x: number, y: number): [string, Box] | undefined {
    return [...boxes].find(
        ([, box]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height,
    )
}

const stubbed: { target: object; name: string; original?: PropertyDescriptor }[] = []

function stub(target: object, name: string, value: unknown) {
    stubbed.push({ target, name, original: Object.getOwnPropertyDescriptor(target, name) })
    Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

function renderedSource(): string {
    const calls = vi.mocked(mermaid.render).mock.calls
    expect(calls).toHaveLength(1)
    return calls[0][1]
}

function golden(name: string): string {
    return `./__golden__/${name}`
}

function json(value: unknown): string {
    return `${JSON.stringify(value, null, 4)}
`
}

/** Renders the whole test model, as the Hub renders a model snapshot. */
async function renderHub(highlights: Highlights) {
    const view = render(
        <ModelGraphView
            renderer="mermaid-class-diagram"
            graph={structuredToModelGraph([root])}
            startIds={[root.id]}
            highlights={highlights}
        />,
    )
    // Two animation frames after rendering, one synchronous paint tags all nodes and draws the
    // rings, so the first tag means the paint is done; untagged nodes show up in the golden file.
    await waitFor(() =>
        expect(view.container.querySelector('g.node[data-hub-resource-id]')).not.toBeNull(),
    )
    return view.container
}

/** Each ring with the resource it encloses; the glow before each ring has an opacity. */
function rings(container: HTMLElement) {
    const rects = [...container.querySelectorAll('g.inconsistency-highlight-layer rect')]
    return rects
        .filter((rect) => !rect.hasAttribute('stroke-opacity'))
        .map((ring) => {
            const glow = ring.previousElementSibling
            const x = Number(ring.getAttribute('x'))
            const y = Number(ring.getAttribute('y'))
            const node = nodeAt(
                x + Number(ring.getAttribute('width')) / 2,
                y + Number(ring.getAttribute('height')) / 2,
            )
            return {
                resourceId: node
                    ? container
                          .querySelector(`[id="${node[0]}"]`)
                          ?.getAttribute('data-hub-resource-id')
                    : null,
                stroke: ring.getAttribute('stroke'),
                strokeWidth: Number(ring.getAttribute('stroke-width')),
                padding: node ? node[1].x - x : null,
                glowWidth: Number(glow?.getAttribute('stroke-width')),
                glowOpacity: Number(glow?.getAttribute('stroke-opacity')),
            }
        })
}

afterEach(() => {
    // Unmount first, so no pending animation frame runs against the restored prototypes.
    cleanup()
    for (const { target, name, original } of stubbed.splice(0).reverse()) {
        if (original) {
            Object.defineProperty(target, name, original)
        } else {
            delete (target as Record<string, unknown>)[name]
        }
    }
    vi.unstubAllGlobals()
    vi.clearAllMocks()
})

describe('Mermaid golden files', () => {
    it('editor: source of the focused element', async () => {
        vi.mocked(mermaid.render).mockResolvedValue({
            svg: '<svg viewBox="0 0 10 10"></svg>',
            diagramType: 'classDiagram',
        })
        const panZoom = { getZoom: vi.fn(), getPan: vi.fn(), destroy: vi.fn() }
        vi.mocked(svgPanZoom).mockReturnValue(panZoom as unknown as SvgPanZoom.Instance)

        const focused = resourceById(FOCUSED_ID)
        const { container } = render(
            <ModelGraphView
                renderer="mermaid-class-diagram"
                graph={structuredToModelGraph([focused])}
                startIds={[focused.id]}
            />,
        )

        await waitFor(() => expect(container.querySelector('svg')).not.toBeNull())
        await expect(renderedSource()).toMatchFileSnapshot(golden('editor-focused-element.mmd'))
    })

    describe('Hub', () => {
        beforeEach(() => {
            // jsdom lays nothing out and has no ResizeObserver.
            stub(SVGElement.prototype, 'getBBox', function (this: SVGElement) {
                return boxes.get(this.id) ?? { x: 0, y: 0, width: 0, height: 0 }
            })
            stub(SVGElement.prototype, 'getCTM', () => null)
            stub(SVGSVGElement.prototype, 'getScreenCTM', () => null)
            vi.stubGlobal(
                'ResizeObserver',
                class {
                    observe() {}
                    disconnect() {}
                },
            )
            vi.mocked(mermaid.render).mockImplementation(async (_id, source) => ({
                svg: mermaidSvg(source),
                diagramType: 'classDiagram',
            }))
        })

        it('source of the model snapshot, unchanged by highlights', async () => {
            const sources: string[] = []
            for (const options of Object.values(HUB_SCENARIOS)) {
                await renderHub(options)
                sources.push(renderedSource())
                cleanup()
                vi.mocked(mermaid.render).mockClear()
            }

            expect(new Set(sources).size).toBe(1)
            await expect(sources[0]).toMatchFileSnapshot(golden('hub-model-snapshot.mmd'))
        })

        it('nodes tagged with their resources and rings for root and selection', async () => {
            const tagged: Record<string, string | null> = {}
            const container = await renderHub(HUB_SCENARIOS.noHighlights)
            for (const group of container.querySelectorAll('g.node')) {
                tagged[group.id] = group.getAttribute('data-hub-resource-id')
            }
            cleanup()

            const ringsByScenario: Record<string, ReturnType<typeof rings>> = {}
            for (const [name, options] of Object.entries(HUB_SCENARIOS)) {
                ringsByScenario[name] = rings(await renderHub(options))
                cleanup()
            }

            await expect(json({ tagged, rings: ringsByScenario })).toMatchFileSnapshot(
                golden('hub-highlights.json'),
            )
        })
    })
})
