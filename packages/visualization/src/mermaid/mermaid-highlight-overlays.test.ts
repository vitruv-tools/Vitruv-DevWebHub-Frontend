import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Property, StructuredResource } from '@vitruv-tools/devwebhub-model'
import {
    applyInconsistencyHighlightOverlays,
    findResourceIdFromPointer,
    tagMermaidResourceNodes,
} from './mermaid-highlight-overlays.ts'

type Info = StructuredResource['attributes'][0]['info']
type Box = { x: number; y: number; width: number; height: number }

const RED = '#ff1744'
const BLUE = '#2979ff'
const TAG = 'data-hub-resource-id'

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

const customer = resource('cust', 'Customer')
const order = resource('order', 'Order')
const invoice = resource('invoice', 'Invoice')
const resourcesById = new Map([customer, order, invoice].map((r) => [r.id, r]))
const mermaidIds = { root: 'nroot', cust: 'n1', order: 'n12' }

// jsdom lays nothing out: getBBox answers from this table, getCTM and getScreenCTM are null.
const boxes: Record<string, Box> = {
    'classId-nroot-0': { x: 0, y: 0, width: 200, height: 100 },
    'classId-n1-1': { x: 10, y: 10, width: 40, height: 20 },
    'classId-n12-2': { x: 100, y: 60, width: 60, height: 30 },
    unmapped: { x: 150, y: 10, width: 30, height: 20 },
}

function drawDiagram(): SVGSVGElement {
    document.body.innerHTML = `
        <svg viewBox="0 0 200 100">
            <g class="node" id="classId-nroot-0">
                <g class="node" id="classId-n1-1"><text class="nodeLabel">Customer : Entity</text></g>
                <g class="node" id="classId-n12-2"><text class="nodeLabel">Order : Entity</text></g>
            </g>
            <g class="node" id="unmapped"><text class="nodeLabel">Invoice : Entity</text></g>
        </svg>`
    return document.querySelector('svg') as SVGSVGElement
}

function group(id: string): SVGGElement {
    return document.getElementById(id) as unknown as SVGGElement
}

function boxOf(rect: Element): Box {
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((name) =>
        Number(rect.getAttribute(name)),
    )
    return { x, y, width, height }
}

function encloses(outer: Box, inner: Box): boolean {
    return (
        outer.x < inner.x &&
        outer.y < inner.y &&
        outer.x + outer.width > inner.x + inner.width &&
        outer.y + outer.height > inner.y + inner.height
    )
}

/** The rings of the highlight layer; the glow behind each ring is drawn with an opacity. */
function rings(svg: SVGSVGElement): { stroke: string | null; box: Box }[] {
    return [...svg.querySelectorAll('g.inconsistency-highlight-layer rect')]
        .filter((rect) => !rect.hasAttribute('stroke-opacity'))
        .map((rect) => ({ stroke: rect.getAttribute('stroke'), box: boxOf(rect) }))
}

function glows(svg: SVGSVGElement): { stroke: string | null; box: Box }[] {
    return [...svg.querySelectorAll('g.inconsistency-highlight-layer rect')]
        .filter((rect) => rect.hasAttribute('stroke-opacity'))
        .map((rect) => ({ stroke: rect.getAttribute('stroke'), box: boxOf(rect) }))
}

function viewBox(svg: SVGSVGElement): Box {
    const [x, y, width, height] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number)
    return { x, y, width, height }
}

const stubbed: { target: object; name: string; original?: PropertyDescriptor }[] = []

function stub(target: object, name: string, value: unknown) {
    stubbed.push({ target, name, original: Object.getOwnPropertyDescriptor(target, name) })
    Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

beforeEach(() => {
    stub(SVGElement.prototype, 'getBBox', function (this: SVGElement) {
        return boxes[this.id] ?? { x: 0, y: 0, width: 0, height: 0 }
    })
    stub(SVGElement.prototype, 'getCTM', () => null)
    stub(SVGSVGElement.prototype, 'getScreenCTM', () => null)
})

afterEach(() => {
    for (const { target, name, original } of stubbed.splice(0).reverse()) {
        if (original) {
            Object.defineProperty(target, name, original)
        } else {
            delete (target as Record<string, unknown>)[name]
        }
    }
    document.body.innerHTML = ''
})

describe('tagMermaidResourceNodes', () => {
    it('tags leaf nodes by Mermaid id and by unique label, but not parent containers', () => {
        const svg = drawDiagram()

        tagMermaidResourceNodes(svg, mermaidIds, resourcesById)

        expect(group('classId-n1-1').getAttribute(TAG)).toBe('cust')
        expect(group('classId-n12-2').getAttribute(TAG)).toBe('order')
        expect(group('unmapped').getAttribute(TAG)).toBe('invoice')
        expect(group('classId-nroot-0').hasAttribute(TAG)).toBe(false)
        expect(group('classId-n1-1').style.cursor).toBe('pointer')
    })

    it('leaves a node untagged when its label fits several resources', () => {
        const svg = drawDiagram()
        const twin = resource('twin', 'Invoice')

        tagMermaidResourceNodes(svg, mermaidIds, new Map([...resourcesById, [twin.id, twin]]))

        expect(group('unmapped').hasAttribute(TAG)).toBe(false)
    })

    it('drops tags that no longer match', () => {
        const svg = drawDiagram()
        group('unmapped').setAttribute(TAG, 'stale')

        tagMermaidResourceNodes(svg, mermaidIds, new Map([[customer.id, customer]]))

        expect(group('unmapped').hasAttribute(TAG)).toBe(false)
    })
})

describe('applyInconsistencyHighlightOverlays', () => {
    it('rings the inconsistency root red, with a glow, and widens the viewBox to show it', () => {
        const svg = drawDiagram()

        applyInconsistencyHighlightOverlays(
            svg,
            { rootResourceId: 'cust' },
            mermaidIds,
            resourcesById,
        )

        expect(
            svg.querySelector('g.inconsistency-highlight-layer')?.getAttribute('pointer-events'),
        ).toBe('none')
        const [ring] = rings(svg)
        expect(rings(svg)).toHaveLength(1)
        expect(ring.stroke).toBe(RED)
        expect(encloses(ring.box, boxes['classId-n1-1'])).toBe(true)
        expect(glows(svg)).toHaveLength(1)
        expect(glows(svg)[0].stroke).toBe(RED)
        expect(encloses(glows(svg)[0].box, ring.box)).toBe(true)
        expect(svg.getAttribute('data-hub-base-viewbox')).toBe('0 0 200 100')
        expect(encloses(viewBox(svg), glows(svg)[0].box)).toBe(true)
        expect(encloses(viewBox(svg), { x: 1, y: 1, width: 198, height: 98 })).toBe(true)
        expect(svg.style.overflow).toBe('visible')
    })

    it('repaints from the original viewBox instead of growing it', () => {
        const svg = drawDiagram()
        const options = { rootResourceId: 'cust' }
        applyInconsistencyHighlightOverlays(svg, options, mermaidIds, resourcesById)
        const firstViewBox = svg.getAttribute('viewBox')
        expect(rings(svg)).toHaveLength(1)
        expect(firstViewBox).not.toBe('0 0 200 100')

        applyInconsistencyHighlightOverlays(svg, options, mermaidIds, resourcesById)

        expect(svg.getAttribute('viewBox')).toBe(firstViewBox)
        expect(rings(svg)).toHaveLength(1)
        expect(glows(svg)).toHaveLength(1)
    })

    it('rings a selection that is not a root blue', () => {
        const svg = drawDiagram()

        applyInconsistencyHighlightOverlays(
            svg,
            { rootResourceId: 'cust', selectedResourceId: 'order' },
            mermaidIds,
            resourcesById,
        )

        const [red, blue] = rings(svg)
        expect([red.stroke, blue.stroke]).toEqual([RED, BLUE])
        expect(encloses(red.box, boxes['classId-n1-1'])).toBe(true)
        expect(encloses(blue.box, boxes['classId-n12-2'])).toBe(true)
    })

    it('nests the red ring inside the blue one when the root is selected', () => {
        const svg = drawDiagram()

        applyInconsistencyHighlightOverlays(
            svg,
            { rootResourceId: 'cust', selectedResourceId: 'cust' },
            mermaidIds,
            resourcesById,
        )

        const [red, blue] = rings(svg)
        expect([red.stroke, blue.stroke]).toEqual([RED, BLUE])
        expect(encloses(red.box, boxes['classId-n1-1'])).toBe(true)
        expect(encloses(blue.box, red.box)).toBe(true)
    })

    it('rings each of several roots once and prefers the list over the single root', () => {
        const svg = drawDiagram()

        applyInconsistencyHighlightOverlays(
            svg,
            { rootResourceId: 'invoice', rootResourceIds: ['cust', 'cust', 'order', ''] },
            mermaidIds,
            resourcesById,
        )

        const [first, second] = rings(svg)
        expect(rings(svg).map((ring) => ring.stroke)).toEqual([RED, RED])
        expect(encloses(first.box, boxes['classId-n1-1'])).toBe(true)
        expect(encloses(second.box, boxes['classId-n12-2'])).toBe(true)
    })

    it('rings a node that only its label identifies', () => {
        const svg = drawDiagram()

        applyInconsistencyHighlightOverlays(
            svg,
            { rootResourceId: 'invoice' },
            mermaidIds,
            resourcesById,
        )

        expect(rings(svg)).toHaveLength(1)
        expect(encloses(rings(svg)[0].box, boxes.unmapped)).toBe(true)
    })

    it('maps the node from screen to diagram coordinates when the browser has laid it out', () => {
        const svg = drawDiagram()
        // The diagram is shown at twice its size; getBBox would point elsewhere.
        stub(svg, 'getScreenCTM', () => ({ inverse: () => ({ scale: 0.5 }) }))
        stub(svg, 'createSVGPoint', () => {
            const point = {
                x: 0,
                y: 0,
                matrixTransform: (matrix: { scale: number }) => ({
                    x: point.x * matrix.scale,
                    y: point.y * matrix.scale,
                }),
            }
            return point
        })
        stub(group('classId-n1-1'), 'getBBox', () => ({ x: 500, y: 500, width: 1, height: 1 }))
        stub(group('classId-n1-1'), 'getBoundingClientRect', () => ({
            left: 20,
            top: 20,
            right: 100,
            bottom: 60,
            width: 80,
            height: 40,
        }))

        applyInconsistencyHighlightOverlays(svg, { rootResourceId: 'cust' }, mermaidIds)

        const [ring] = rings(svg)
        expect(encloses(ring.box, boxes['classId-n1-1'])).toBe(true)
        expect(ring.box.x).toBeGreaterThan(0)
    })

    it('clears earlier rings and draws nothing without options', () => {
        const svg = drawDiagram()
        applyInconsistencyHighlightOverlays(svg, { rootResourceId: 'cust' }, mermaidIds)
        expect(rings(svg)).toHaveLength(1)

        applyInconsistencyHighlightOverlays(svg, undefined, mermaidIds)

        expect(svg.querySelectorAll('g.inconsistency-highlight-layer rect')).toHaveLength(0)
    })

    it('draws nothing and keeps the viewBox when the resource has no node', () => {
        const svg = drawDiagram()

        applyInconsistencyHighlightOverlays(svg, { rootResourceId: 'missing' }, mermaidIds)

        expect(svg.querySelectorAll('g.inconsistency-highlight-layer rect')).toHaveLength(0)
        expect(svg.getAttribute('viewBox')).toBe('0 0 200 100')
    })
})

describe('findResourceIdFromPointer', () => {
    function pointAt(...elements: Element[]) {
        stub(document, 'elementsFromPoint', () => elements)
    }

    it('prefers the smallest tagged node under the pointer', () => {
        const svg = drawDiagram()
        tagMermaidResourceNodes(svg, mermaidIds, resourcesById)
        group('classId-nroot-0').setAttribute(TAG, 'root')
        pointAt(group('classId-nroot-0'), group('classId-n1-1').querySelector('text') as Element)

        expect(findResourceIdFromPointer(20, 20, svg)).toBe('cust')
    })

    it('ignores the highlight layer and then hit-tests the tagged nodes', () => {
        const svg = drawDiagram()
        applyInconsistencyHighlightOverlays(
            svg,
            { rootResourceId: 'order' },
            mermaidIds,
            resourcesById,
        )
        pointAt(svg.querySelector('g.inconsistency-highlight-layer rect') as Element)
        stub(group('classId-n12-2'), 'getBoundingClientRect', () => ({
            left: 100,
            top: 60,
            right: 160,
            bottom: 90,
            width: 60,
            height: 30,
        }))

        expect(findResourceIdFromPointer(120, 70, svg)).toBe('order')
        expect(findResourceIdFromPointer(10, 95, svg)).toBeNull()
    })

    it('returns null without a tagged node or a diagram', () => {
        drawDiagram()
        pointAt()

        expect(findResourceIdFromPointer(20, 20)).toBeNull()
    })
})
