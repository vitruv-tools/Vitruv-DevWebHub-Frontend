import { describe, expect, it, vi } from 'vitest'
import {
    findStructuredResourceById,
    getAllStructuredResources,
    getTypesToStructuresResources,
    match,
} from './structured-resource-helpers.ts'
import type {
    StructuredEcoreClass,
    StructuredEcorePropertyInfo,
} from '../types/structured-ecore-model.ts'
import type { StructuredResource } from '../types/structured-resource.ts'

function ecoreClass(name: string): StructuredEcoreClass {
    return {
        id: `type-${name}`,
        name,
        packageEntries: [],
        subTypes: [],
        superTypes: [],
        directSuperTypes: [],
        attributes: {},
        simpleReferences: {},
        containmentReferences: {},
        isPrimitive: false,
        canInstantiate: true,
        literals: undefined,
    }
}

function containmentInfo(name: string, type: StructuredEcoreClass): StructuredEcorePropertyInfo {
    return {
        id: name,
        name,
        type,
        isArray: true,
        minItems: 0,
        maxItems: Infinity,
        uniqueItems: true,
        isInherited: false,
    }
}

function resource(
    id: string,
    typeName: string,
    children: StructuredResource | StructuredResource[] | undefined = undefined,
): StructuredResource {
    const type = ecoreClass(typeName)
    return {
        id,
        type,
        attributes: [],
        simpleReferences: [],
        containmentReferences:
            children === undefined
                ? []
                : [{ info: containmentInfo('children', type), value: children }],
        resourceSetInfo: undefined,
        propertiesWithErrors: [],
        parentId: undefined,
    }
}

// system ─┬─ engine ── piston
//         └─ wheel
const piston = resource('piston', 'Part')
const engine = resource('engine', 'Component', piston)
const wheel = resource('wheel', 'Part')
const system = resource('system', 'System', [engine, wheel])

describe('findStructuredResourceById', () => {
    it('is undefined without resources', () => {
        expect(findStructuredResourceById(undefined, 'system')).toBeUndefined()
    })

    it('finds a single resource by its id', () => {
        expect(findStructuredResourceById(system, 'system')).toBe(system)
    })

    it('finds nested resources in list and single-valued containments', () => {
        expect(findStructuredResourceById([wheel, system], 'engine')).toBe(engine)
        expect(findStructuredResourceById(system, 'piston')).toBe(piston)
    })

    it('is undefined for an unknown id', () => {
        expect(findStructuredResourceById([system], 'brake')).toBeUndefined()
    })
})

describe('getAllStructuredResources', () => {
    it('is empty without resources', () => {
        expect(getAllStructuredResources(undefined)).toEqual([])
    })

    it('lists each resource before its children, depth first', () => {
        expect(getAllStructuredResources([system]).map((res) => res.id)).toEqual([
            'system',
            'engine',
            'piston',
            'wheel',
        ])
    })

    it('skips a containment without value', () => {
        const empty = resource('empty', 'System')
        empty.containmentReferences = [
            { info: containmentInfo('children', empty.type), value: undefined },
        ]
        expect(getAllStructuredResources([empty]).map((res) => res.id)).toEqual(['empty'])
    })
})

describe('getTypesToStructuresResources', () => {
    it('is empty without resources', () => {
        expect(getTypesToStructuresResources(undefined)).toEqual({})
    })

    it('groups all resources, nested ones included, by type id', () => {
        const groups = getTypesToStructuresResources([system])

        expect(Object.keys(groups).sort()).toEqual(['type-Component', 'type-Part', 'type-System'])
        expect(groups['type-Part'].map((res) => res.id)).toEqual(['piston', 'wheel'])
        expect(groups['type-Component']).toEqual([engine])
        expect(groups['type-System']).toEqual([system])
    })
})

describe('match', () => {
    const ifNil = vi.fn(() => 'nil')
    const ifSingle = vi.fn((single: unknown) => `single ${String(single)}`)
    const ifArray = vi.fn((array: unknown[]) => `array ${array.length}`)

    it('calls the callback that fits the value', () => {
        expect(match(undefined, ifNil, ifSingle, ifArray)).toBe('nil')
        expect(match('a', ifNil, ifSingle, ifArray)).toBe('single a')
        expect(match(['a', 'b'], ifNil, ifSingle, ifArray)).toBe('array 2')
    })

    it('treats null as a single value', () => {
        expect(match(null, ifNil, ifSingle, ifArray)).toBe('single null')
    })

    it('accepts undefined whatever shallBeArray says', () => {
        expect(match(undefined, ifNil, ifSingle, ifArray, true)).toBe('nil')
        expect(match(undefined, ifNil, ifSingle, ifArray, false)).toBe('nil')
    })

    it('checks the value against shallBeArray', () => {
        expect(match(['a'], ifNil, ifSingle, ifArray, true)).toBe('array 1')
        expect(match('a', ifNil, ifSingle, ifArray, false)).toBe('single a')
        expect(() => match(['a'], ifNil, ifSingle, ifArray, false)).toThrow(
            'is an array, but shall not be an array',
        )
        expect(() => match('a', ifNil, ifSingle, ifArray, true)).toThrow(
            'is not an array, but shall be an array',
        )
    })
})
