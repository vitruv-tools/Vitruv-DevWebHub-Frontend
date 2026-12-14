// Tests of `ModelGraphView` and the renderers the package registers (spec 007 FR-012,
// contracts/visualization.md).

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import mermaid from 'mermaid'
import svgPanZoom from 'svg-pan-zoom'
import type { ModelElement, ModelGraph } from '@vitruv-tools/devwebhub-model'
import { ModelGraphView, registerRenderer } from '../index.ts'
import type { RenderOptions } from './renderer.ts'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))
vi.mock('svg-pan-zoom', () => ({ default: vi.fn() }))

function element(id: string, label: string, parentId?: string): ModelElement {
    return { id, eClass: 'Entity', label, attributes: [], ...(parentId ? { parentId } : {}) }
}

const graph: ModelGraph = {
    elements: [element('a', 'Alpha'), element('b', 'Beta', 'a'), element('c', 'Gamma')],
    references: [{ sourceId: 'a', targetId: 'b', name: 'children', containment: true }],
    correspondences: [],
    truncated: false,
}

/** Arguments of the calls to `mermaid.render`: the id of the SVG and the source. */
async function renderedByMermaid(): Promise<[string, string]> {
    await waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(1))
    const [id, source] = vi.mocked(mermaid.render).mock.calls[0]
    return [id, source]
}

afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
})

describe('ModelGraphView', () => {
    it('renders the graph with the named renderer and passes start, highlights and selection', () => {
        const calls: [ModelGraph, RenderOptions][] = []
        registerRenderer({
            name: 'test-recording',
            label: 'Recording',
            render: (renderedGraph, options) => {
                calls.push([renderedGraph, options])
                return <p>recorded</p>
            },
        })
        const onSelect = vi.fn()

        render(
            <ModelGraphView
                renderer="test-recording"
                graph={graph}
                startIds={['c', 'a']}
                highlights={{ primary: ['b'], selected: ['c'] }}
                onSelect={onSelect}
            />,
        )

        expect(screen.getByText('recorded')).not.toBeNull()
        expect(calls).toEqual([
            [
                graph,
                { startIds: ['c', 'a'], highlights: { primary: ['b'], selected: ['c'] }, onSelect },
            ],
        ])
    })

    it('names an unknown renderer instead of rendering', () => {
        render(<ModelGraphView renderer="test-missing" graph={graph} />)

        expect(screen.getByText(/test-missing/)).not.toBeNull()
    })

    it('class diagram: pannable editor diagram from the start elements', async () => {
        vi.mocked(mermaid.render).mockResolvedValue({
            svg: '<svg viewBox="0 0 10 10"></svg>',
            diagramType: 'classDiagram',
        })
        const panZoom = { getZoom: vi.fn(), getPan: vi.fn(), destroy: vi.fn() }
        vi.mocked(svgPanZoom).mockReturnValue(panZoom as unknown as SvgPanZoom.Instance)

        render(<ModelGraphView renderer="mermaid-class-diagram" graph={graph} startIds={['c']} />)

        const [id, source] = await renderedByMermaid()
        expect(id).toMatch(/^mermaid_/)
        expect(source).toContain('class nc["Gamma : Entity"]')
        expect(source).not.toContain('Alpha')
        await waitFor(() => expect(svgPanZoom).toHaveBeenCalledTimes(1))
    })

    it('class diagram: Hub diagram with highlights, from the elements without parent', async () => {
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe() {}
                disconnect() {}
            },
        )
        vi.mocked(mermaid.render).mockResolvedValue({
            svg: '<svg viewBox="0 0 10 10"></svg>',
            diagramType: 'classDiagram',
        })

        render(
            <ModelGraphView
                renderer="mermaid-class-diagram"
                graph={graph}
                highlights={{ primary: ['a'] }}
            />,
        )

        const [id, source] = await renderedByMermaid()
        expect(id).toMatch(/^hub_mermaid_/)
        expect(source).toMatch(/Alpha[\s\S]*Beta[\s\S]*Gamma/)
        expect(svgPanZoom).not.toHaveBeenCalled()
    })

    it('model tree: elements under their containers, selection reported by id', () => {
        const onSelect = vi.fn()

        render(<ModelGraphView renderer="model-tree" graph={graph} onSelect={onSelect} />)

        const alpha = screen.getByText('Alpha : Entity').closest('[role="treeitem"]')
        expect(alpha?.textContent).toContain('Beta : Entity')
        expect(screen.getByText('Gamma : Entity')).not.toBeNull()

        fireEvent.click(screen.getByText('Gamma : Entity'))
        expect(onSelect).toHaveBeenCalledWith('c')
    })
})
