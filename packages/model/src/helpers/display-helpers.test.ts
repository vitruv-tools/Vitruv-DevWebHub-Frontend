import { describe, expect, it } from 'vitest'
import {
    colorOfInputErrorSeverity,
    getTypeOutput,
    modelElementShortLabel,
    structuredResourceLabel,
    structuredResourceShortLabel,
} from './display-helpers.ts'
import type {
    StructuredEcoreClass,
    StructuredEcorePropertyInfo,
} from '../types/structured-ecore-model.ts'
import type { StructuredAttribute, StructuredResource } from '../types/structured-resource.ts'

function ecoreClass(name: string): StructuredEcoreClass {
    return {
        id: name,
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

function propertyInfo(
    name: string,
    overrides: Partial<StructuredEcorePropertyInfo> = {},
): StructuredEcorePropertyInfo {
    return {
        id: name,
        name,
        type: ecoreClass('EString'),
        isArray: false,
        minItems: 0,
        maxItems: 1,
        uniqueItems: false,
        isInherited: false,
        ...overrides,
    }
}

function attribute(name: string, value: unknown): StructuredAttribute {
    return { info: propertyInfo(name), value: value as StructuredAttribute['value'] }
}

function resource(typeName: string, attributes: StructuredAttribute[] = []): StructuredResource {
    return {
        id: 'r1',
        type: ecoreClass(typeName),
        attributes,
        simpleReferences: [],
        containmentReferences: [],
        resourceSetInfo: undefined,
        propertiesWithErrors: [],
        parentId: undefined,
    }
}

describe('structuredResourceLabel', () => {
    it('is the type name without name and value', () => {
        expect(structuredResourceLabel(resource('Component'))).toBe('Component')
    })

    it('puts the name before the type name', () => {
        expect(structuredResourceLabel(resource('Component', [attribute('name', 'engine')]))).toBe(
            'engine : Component',
        )
    })

    it('puts the value after the type name', () => {
        const res = resource('Parameter', [attribute('name', 'speed'), attribute('value', 42)])
        expect(structuredResourceLabel(res)).toBe('speed : Parameter = 42')
    })

    it('shows the values false and 0', () => {
        expect(structuredResourceLabel(resource('Flag', [attribute('value', false)]))).toBe(
            'Flag = false',
        )
        expect(structuredResourceLabel(resource('Count', [attribute('value', 0)]))).toBe(
            'Count = 0',
        )
    })

    it('ignores a value that is an object or an array', () => {
        expect(structuredResourceLabel(resource('Flag', [attribute('value', ['a'])]))).toBe('Flag')
        expect(structuredResourceLabel(resource('Flag', [attribute('value', { a: 1 })]))).toBe(
            'Flag',
        )
    })

    it.each([
        ['name', 'title'],
        ['title', 'label'],
        ['label', 'header'],
        ['header', 'heading'],
        ['heading', 'caption'],
    ])('takes %s before %s', (first, second) => {
        const res = resource('Element', [attribute(second, 'second'), attribute(first, 'first')])
        expect(structuredResourceLabel(res)).toBe('first : Element')
    })

    it('skips a name attribute that is not a string', () => {
        const res = resource('Element', [attribute('name', 7), attribute('caption', 'shown')])
        expect(structuredResourceLabel(res)).toBe('shown : Element')
    })

    it('treats an empty name as no name', () => {
        expect(structuredResourceLabel(resource('Element', [attribute('name', '')]))).toBe(
            'Element',
        )
    })
})

describe('structuredResourceShortLabel', () => {
    it('is the type name without a name', () => {
        expect(structuredResourceShortLabel(resource('Component'))).toBe('Component')
    })

    it('combines name and type name without the value', () => {
        const res = resource('Parameter', [attribute('name', 'speed'), attribute('value', 42)])
        expect(structuredResourceShortLabel(res)).toBe('speed : Parameter')
    })

    it('truncates the name to the maximum length', () => {
        const res = resource('Component', [attribute('title', 'transmission')])
        expect(structuredResourceShortLabel(res, 5)).toBe('trans… : Component')
    })

    it('keeps a name that fits the maximum length', () => {
        const res = resource('Component', [attribute('title', 'gear')])
        expect(structuredResourceShortLabel(res, 4)).toBe('gear : Component')
    })
})

describe('modelElementShortLabel', () => {
    it('gives the short label of the structured resource the element comes from', () => {
        const element = { id: 'c', eClass: 'Component', label: '', attributes: [] }
        expect(modelElementShortLabel(element)).toBe('Component')
        expect(modelElementShortLabel({ ...element, label: 'transmission' }, 5)).toBe(
            'trans… : Component',
        )
    })
})

describe('colorOfInputErrorSeverity', () => {
    it('maps reject to error and warn to warn', () => {
        expect(colorOfInputErrorSeverity('reject')).toBe('error')
        expect(colorOfInputErrorSeverity('warn')).toBe('warn')
    })

    it('is undefined without a severity', () => {
        expect(colorOfInputErrorSeverity(undefined)).toBeUndefined()
    })
})

describe('getTypeOutput', () => {
    it('is the type name for a single-valued property', () => {
        expect(getTypeOutput(propertyInfo('p', { minItems: 1, maxItems: 1 }))).toBe('EString')
    })

    it.each([
        [0, Infinity, 'EString[]'],
        [1, Infinity, 'EString[1;]'],
        [0, 3, 'EString[;3]'],
        [2, 5, 'EString[2;5]'],
    ])('shows the bounds %s to %s of an array as %s', (minItems, maxItems, expected) => {
        expect(getTypeOutput(propertyInfo('p', { isArray: true, minItems, maxItems }))).toBe(
            expected,
        )
    })
})
