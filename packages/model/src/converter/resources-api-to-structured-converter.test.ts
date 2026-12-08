import { describe, expect, it } from 'vitest'
import { testHelperApiResources } from '../../../../src/test-helper/test-model/vsum/api-resources'
import { ResourcesApiToStructuredConverter } from './resources-api-to-structured-converter'
import { testHelperStructuredEcoreModel } from '../../../../src/test-helper/test-model/ecore-model/structured-ecore-model'
import { testHelperStructuredResources } from '../../../../src/test-helper/test-model/vsum/structured-resources'
import { getAllStructuredResources } from '../helpers/structured-resource-helpers'

describe('resources-api-to-structured-converter', () => {
    it('converts', () => {
        const underTest = new ResourcesApiToStructuredConverter()

        const expected = [testHelperStructuredResources]
        const encodedExpected = JSON.stringify(expected)

        const actual = underTest.convert([testHelperApiResources], [testHelperStructuredEcoreModel])
        const encodedActual = JSON.stringify(actual)

        expect(encodedActual).toEqual(encodedExpected)
    })

    it('gives contained resources without _id unique ids', () => {
        // Shape of a Hub model snapshot: the committed resource set holds a saved object, an
        // object created before the commit, and an object the backend added, the last two
        // without _id.
        const resourceSet = [
            {
                uri: '/example.model',
                content: {
                    _id: '/',
                    eClass: 'http://vitruv.tools/testmetamodels06/model#//TestAll',
                    testAttributes: [
                        { _id: '//@testAttributes.0' },
                        { testString0To1: 'new' },
                        { testString0To1: 'added' },
                    ],
                },
            },
        ]

        const actual = new ResourcesApiToStructuredConverter().convert(resourceSet, [
            testHelperStructuredEcoreModel,
        ])

        const ids = getAllStructuredResources(actual).map((resource) => resource.id)
        expect(ids).toHaveLength(4)
        expect(new Set(ids).size).toBe(4)
        expect(ids).toContain('.0///@testAttributes.0')
    })

    it('builds path ids from containment names, array indexes and the parent id', () => {
        // An unsaved object holding a single contained object and an array of two.
        const resourceSet = [
            {
                uri: '/example.model',
                content: {
                    _id: '/',
                    eClass: 'http://vitruv.tools/testmetamodels06/model#//TestAll',
                    testContainmentReferences: [
                        {
                            testContainmentReference0To1: {},
                            testContainmentReference0To3: [{}, {}],
                        },
                    ],
                },
            },
        ]

        const actual = new ResourcesApiToStructuredConverter().convert(resourceSet, [
            testHelperStructuredEcoreModel,
        ])

        const parent = '.0///testContainmentReferences[0]'
        expect(getAllStructuredResources(actual).map((resource) => resource.id)).toEqual([
            '.0//',
            parent,
            `${parent}/testContainmentReference0To1`,
            `${parent}/testContainmentReference0To3[0]`,
            `${parent}/testContainmentReference0To3[1]`,
        ])
    })
})
