import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mermaid from 'mermaid'
import {
    type Property,
    type StructuredResource,
    structuredToModelGraph,
} from '@vitruv-tools/devwebhub-model'
import { ModelGraphToMermaidConverter } from './model-graph-to-mermaid-converter.ts'
import { HubMermaidDiagram } from './HubMermaidDiagram.tsx'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

type Info = StructuredResource['attributes'][0]['info']

const RED = '#ff1744'
const BLUE = '#2979ff'

function resource(id: string, name: string): StructuredResource {
    const nameAttribute: Property<string> = {
        value: name,
        info: { name: 'name', type: { name: 'EString' } } as unknown as Info,
    }
    return {
        id,
        parentId: undefined,
        type: { name: 'Entity' } as unknown as StructuredResource['type'],
        attributes: [nameAttribute],
        simpleReferences: [],
        containmentReferences: [],
        resourceSetInfo: undefined,
        propertiesWithErrors: [],
    }
}

/** The Hub's props: the graph of the resources, starting from them. */
function graphOf(resources: StructuredResource[]) {
    return { graph: structuredToModelGraph(resources), startIds: resources.map(({ id }) => id) }
}

const customer = resource('cust', 'Customer')
const order = resource('order', 'Order')

// The converter names the nodes `ncust` and `norder`; Mermaid wraps them in `classId-…` groups.
const renderedSvg = `
    <svg viewBox="0 0 200 100">
        <g class="node" id="classId-ncust-0"><text class="nodeLabel">Customer : Entity</text></g>
        <g class="node" id="classId-norder-1"><text class="nodeLabel">Order : Entity</text></g>
    </svg>`

const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {
    'classId-ncust-0': { x: 10, y: 10, width: 40, height: 20 },
    'classId-norder-1': { x: 100, y: 60, width: 60, height: 30 },
}

const stubbed: { target: object; name: string; original?: PropertyDescriptor }[] = []

function stub(target: object, name: string, value: unknown) {
    stubbed.push({ target, name, original: Object.getOwnPropertyDescriptor(target, name) })
    Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

/** Stroke colours of the rings; the glow behind each ring is drawn with an opacity. */
function ringStrokes(container: HTMLElement): (string | null)[] {
    return [...container.querySelectorAll('g.inconsistency-highlight-layer rect')]
        .filter((rect) => !rect.hasAttribute('stroke-opacity'))
        .map((rect) => rect.getAttribute('stroke'))
}

/** The viewport holds the container, which holds the stage that carries the pan. */
function parts(container: HTMLElement) {
    const viewport = container.firstElementChild as HTMLElement
    const stage = viewport.firstElementChild?.firstElementChild as HTMLElement
    return { viewport, stage, svg: stage.querySelector('svg') as SVGSVGElement }
}

function panX(stage: HTMLElement): number {
    return Number(/translate\((-?[\d.]+)px/.exec(stage.style.transform)?.[1])
}

async function renderDiagram(onSelectResource?: (id: string) => void) {
    const view = render(
        <HubMermaidDiagram {...graphOf([customer, order])} onSelectResource={onSelectResource} />,
    )
    await waitFor(() =>
        expect(
            view.container.querySelector('#classId-norder-1')?.hasAttribute('data-hub-resource-id'),
        ).toBe(true),
    )
    return view
}

beforeEach(() => {
    // jsdom lays nothing out and has no ResizeObserver.
    stub(SVGElement.prototype, 'getBBox', function (this: SVGElement) {
        return boxes[this.id] ?? { x: 0, y: 0, width: 0, height: 0 }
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
    vi.mocked(mermaid.render).mockResolvedValue({ svg: renderedSvg, diagramType: 'classDiagram' })
})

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

describe('HubMermaidDiagram', () => {
    it('renders all resources and rings the inconsistency root red', async () => {
        const { container } = render(
            <HubMermaidDiagram
                {...graphOf([customer, order])}
                highlightOptions={{ rootResourceId: 'cust' }}
            />,
        )

        await waitFor(() => expect(ringStrokes(container)).toEqual([RED]))
        const source = vi.mocked(mermaid.render).mock.calls[0][1]
        expect(source).toContain('"Customer : Entity"')
        expect(source).toContain('"Order : Entity"')
        expect(source).toBe(
            new ModelGraphToMermaidConverter().convert(structuredToModelGraph([customer, order])),
        )
        expect(
            container.querySelector('#classId-ncust-0')?.getAttribute('data-hub-resource-id'),
        ).toBe('cust')
        expect(
            container.querySelector('#classId-norder-1')?.getAttribute('data-hub-resource-id'),
        ).toBe('order')
    })

    it('adds a blue ring when a resource is selected', async () => {
        const resources = [customer, order]
        const { container, rerender } = render(
            <HubMermaidDiagram
                {...graphOf(resources)}
                highlightOptions={{ rootResourceId: 'cust' }}
            />,
        )
        await waitFor(() => expect(ringStrokes(container)).toEqual([RED]))

        rerender(
            <HubMermaidDiagram
                {...graphOf(resources)}
                highlightOptions={{ rootResourceId: 'cust', selectedResourceId: 'order' }}
            />,
        )

        await waitFor(() => expect(ringStrokes(container)).toEqual([RED, BLUE]))
    })

    it('selects the resource that is clicked without dragging', async () => {
        const onSelectResource = vi.fn()
        const { container } = await renderDiagram(onSelectResource)
        const label = container.querySelector('#classId-norder-1 text') as Element
        stub(document, 'elementsFromPoint', () => [label])
        const { viewport } = parts(container)

        fireEvent.pointerDown(viewport, { button: 0, pointerId: 1, clientX: 120, clientY: 70 })
        fireEvent.pointerUp(viewport, { button: 0, pointerId: 1, clientX: 121, clientY: 70 })

        expect(onSelectResource).toHaveBeenCalledWith('order')
    })

    it('pans instead of selecting when the pointer is dragged', async () => {
        const onSelectResource = vi.fn()
        const { container } = await renderDiagram(onSelectResource)
        const label = container.querySelector('#classId-norder-1 text') as Element
        stub(document, 'elementsFromPoint', () => [label])
        const { viewport, stage } = parts(container)
        stub(viewport, 'setPointerCapture', vi.fn())
        stub(viewport, 'hasPointerCapture', () => true)
        stub(viewport, 'releasePointerCapture', vi.fn())
        const before = panX(stage)

        fireEvent.pointerDown(viewport, { button: 0, pointerId: 1, clientX: 120, clientY: 70 })
        fireEvent.pointerMove(viewport, { pointerId: 1, clientX: 130, clientY: 70 })
        fireEvent.pointerUp(viewport, { button: 0, pointerId: 1, clientX: 130, clientY: 70 })

        expect(onSelectResource).not.toHaveBeenCalled()
        expect(panX(stage)).toBeCloseTo(before + 10)
    })

    it('zooms with the wheel between a quarter and four times the fitted size', async () => {
        const { container } = await renderDiagram()
        const { viewport, svg } = parts(container)
        const width = () => Number(svg.getAttribute('width'))
        const fitted = width()

        for (let i = 0; i < 40; i++) {
            fireEvent.wheel(viewport, { deltaY: -100 })
        }
        expect(width() / fitted).toBeCloseTo(4, 1)

        for (let i = 0; i < 80; i++) {
            fireEvent.wheel(viewport, { deltaY: 100 })
        }
        expect(width() / fitted).toBeCloseTo(0.25, 1)
    })

    it('shows the source and the error when rendering fails', async () => {
        vi.mocked(mermaid.render).mockRejectedValue(new Error('Lexical error'))

        const { container } = render(<HubMermaidDiagram {...graphOf([customer])} />)

        await waitFor(() => expect(container.querySelector('pre')).not.toBeNull())
        expect(container.querySelector('pre')?.textContent).toContain('⚠️ Lexical error')
    })
})
