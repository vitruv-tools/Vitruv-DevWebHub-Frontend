// Tests converting structured resources (editor view content, Hub model snapshot) into the
// model graph that the renderers take (spec 007 FR-012, contracts/visualization.md).

import { describe, expect, it } from 'vitest'
import type { Property, StructuredResource } from '../types/structured-resource.ts'
import { getAllStructuredResources } from '../helpers/structured-resource-helpers.ts'
import { testHelperStructuredResources } from '../../../../src/test-helper/test-model/vsum/structured-resources.ts'
import { structuredToModelGraph } from './structured-to-model-graph.ts'

type Info = StructuredResource['attributes'][0]['info']

function info(name: string, typeName = 'EString', isArray = false): Info {
    return { name, type: { name: typeName }, isArray } as unknown as Info
}

function attribute(
    name: string,
    value: string | string[] | undefined,
    typeName = 'EString',
    isArray = Array.isArray(value),
): Property<string> {
    return { value, info: info(name, typeName, isArray) }
}

function reference(
    name: string,
    value: StructuredResource | StructuredResource[] | undefined,
): Property<StructuredResource> {
    return { value, info: info(name, 'Entity', Array.isArray(value)) }
}

function resource(
    id: string,
    typeName: string,
    opts: {
        attributes?: Property<string>[]
        simple?: Property<StructuredResource>[]
        contained?: Property<StructuredResource>[]
        parentId?: string
        uri?: string
    } = {},
): StructuredResource {
    return {
        id,
        parentId: opts.parentId,
        type: { name: typeName } as unknown as StructuredResource['type'],
        attributes: opts.attributes ?? [],
        simpleReferences: opts.simple ?? [],
        containmentReferences: opts.contained ?? [],
        resourceSetInfo: opts.uri ? { uri: opts.uri, _id: id } : undefined,
        propertiesWithErrors: [],
    }
}

describe('structuredToModelGraph', () => {
    it('keeps the attributes in order with declared type, multiplicity and value', () => {
        const entity = resource('e', 'Entity', {
            attributes: [
                attribute('name', 'Customer'),
                attribute('age', '42', 'EInt'),
                attribute('tags', ['a', 'b']),
                attribute('note', undefined),
                attribute('aliases', undefined, 'EString', true),
            ],
        })

        const [element] = structuredToModelGraph([entity]).elements

        expect(element.attributes).toEqual([
            { name: 'name', type: 'EString', many: false, value: 'Customer' },
            { name: 'age', type: 'EInt', many: false, value: '42' },
            { name: 'tags', type: 'EString', many: true, value: ['a', 'b'] },
            { name: 'note', type: 'EString', many: false },
            { name: 'aliases', type: 'EString', many: true },
        ])
        // Unset values are absent, not `undefined`.
        expect('value' in element.attributes[3]).toBe(false)
    })

    it('gives each element its id, class, name label, URI and parent', () => {
        const named = resource('n', 'Entity', {
            attributes: [attribute('title', 'Order')],
            parentId: 'root',
            uri: 'model.xmi',
        })
        const unnamed = resource('u', 'Entity', { attributes: [attribute('name', ['x'])] })

        const [first, second] = structuredToModelGraph([named, unnamed]).elements

        expect(first).toMatchObject({
            id: 'n',
            eClass: 'Entity',
            label: 'Order',
            uri: 'model.xmi',
            parentId: 'root',
        })
        // A name that is not a single string gives no label, as in the short label today.
        expect(second.label).toBe('')
        expect(second.parentId).toBeUndefined()
        expect(second.uri).toBeUndefined()
    })

    it('lists simple then containment references in declaration and target order', () => {
        const a = resource('a', 'Entity')
        const b = resource('b', 'Entity')
        const c = resource('c', 'Entity')
        const root = resource('root', 'Root', {
            simple: [reference('favourite', b), reference('none', undefined)],
            contained: [reference('entities', [a, b]), reference('extra', c)],
        })

        const graph = structuredToModelGraph([root])

        expect(graph.references.filter((ref) => ref.sourceId === 'root')).toEqual([
            { sourceId: 'root', targetId: 'b', name: 'favourite', containment: false },
            { sourceId: 'root', targetId: 'a', name: 'entities', containment: true },
            { sourceId: 'root', targetId: 'b', name: 'entities', containment: true },
            { sourceId: 'root', targetId: 'c', name: 'extra', containment: true },
        ])
    })

    it('lists each element once, in depth-first order through simple then contained targets', () => {
        const shared = resource('shared', 'Entity')
        const child = resource('child', 'Entity', { simple: [reference('to', shared)] })
        const first = resource('first', 'Entity', {
            simple: [reference('to', shared)],
            contained: [reference('children', child)],
        })
        const second = resource('second', 'Entity', { simple: [reference('back', first)] })

        const graph = structuredToModelGraph([first, second])

        expect(graph.elements.map((element) => element.id)).toEqual([
            'first',
            'shared',
            'child',
            'second',
        ])
        expect(graph.references).toHaveLength(4)
        expect(graph.correspondences).toEqual([])
        expect(graph.truncated).toBe(false)
    })

    it('keeps the first occurrence of an id', () => {
        const full = resource('x', 'Entity', { attributes: [attribute('name', 'Full')] })
        const stub = resource('x', 'Entity')
        const root = resource('root', 'Root', { simple: [reference('to', [full, stub])] })

        const graph = structuredToModelGraph([root])

        expect(graph.elements.map((element) => element.label)).toEqual(['', 'Full'])
        expect(graph.references.map((ref) => ref.targetId)).toEqual(['x', 'x'])
    })

    it('contains every resource of the test model', () => {
        const graph = structuredToModelGraph([testHelperStructuredResources])
        const ids = new Set(graph.elements.map((element) => element.id))

        for (const res of getAllStructuredResources([testHelperStructuredResources])) {
            expect(ids).toContain(res.id)
        }
        for (const ref of graph.references) {
            expect(ids).toContain(ref.targetId)
        }
    })
})
