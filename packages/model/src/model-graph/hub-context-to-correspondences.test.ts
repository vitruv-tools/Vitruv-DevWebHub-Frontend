// Tests converting the Hub's inconsistency context (`GET /v1/inconsistencies/{id}/context`) into
// the correspondences of a model graph (spec 007 FR-012, contracts/visualization.md).

import { describe, expect, it } from 'vitest'
import type { CorrespondenceEdge, ModelElementNode } from '../types/inconsistency-context.ts'
import type { ModelElement, ModelGraph } from './model-graph.ts'
import { hubContextToCorrespondences } from './hub-context-to-correspondences.ts'

function node(id: string, eClassName: string, displayName = '', uri = ''): ModelElementNode {
    return { id, displayName, eClassName, metamodelName: 'Tests', uri, role: 'context' }
}

function edge(sourceId: string, targetId: string): CorrespondenceEdge {
    return {
        sourceId,
        targetId,
        sourceLabel: `label ${sourceId}`,
        targetLabel: `label ${targetId}`,
    }
}

function element(id: string, eClass: string, label = '', uri?: string): ModelElement {
    return { id, eClass, label, attributes: [], ...(uri ? { uri } : {}) }
}

function graph(...elements: ModelElement[]): ModelGraph {
    return { elements, references: [], correspondences: [], truncated: false }
}

describe('hubContextToCorrespondences', () => {
    it('links the graph elements with the URIs of both ends and keeps the labels', () => {
        const context = {
            elements: [node('s', 'Entity', 'Entity A', 'a.xmi'), node('t', 'Server', '', 'b.xmi')],
            correspondences: [edge('s', 't')],
        }
        const model = graph(element('1', 'Entity', 'A'), element('2', 'Entity', 'A', 'a.xmi'))
        model.elements.push(element('3', 'Server', '', 'b.xmi'))

        expect(hubContextToCorrespondences(context, model)).toEqual([
            { sourceId: '2', targetId: '3', sourceLabel: 'label s', targetLabel: 'label t' },
        ])
    })

    it('falls back to the class and a name in the display name, then to the class', () => {
        const context = {
            elements: [node('s', 'Entity', 'Entity Beta'), node('t', 'Server', 'Server Beta')],
            correspondences: [edge('s', 't')],
        }
        const model = graph(
            element('alpha', 'Entity', 'Alpha'),
            element('beta', 'Entity', 'beta'),
            element('server', 'Server'),
        )

        expect(hubContextToCorrespondences(context, model)).toEqual([
            {
                sourceId: 'beta',
                targetId: 'server',
                sourceLabel: 'label s',
                targetLabel: 'label t',
            },
        ])
    })

    it('skips unknown ends, links of an element to itself and repeated pairs', () => {
        const context = {
            elements: [node('s', 'Entity'), node('t', 'Server'), node('u', 'Entity')],
            correspondences: [
                edge('s', 'missing'),
                edge('s', 't'),
                edge('t', 's'),
                edge('s', 'u'),
                edge('u', 'ghost'),
            ],
        }
        context.elements.push(node('ghost', 'Device'))
        const model = graph(element('e', 'Entity'), element('server', 'Server'))

        expect(
            hubContextToCorrespondences(context, model).map(({ sourceId, targetId }) => [
                sourceId,
                targetId,
            ]),
        ).toEqual([['e', 'server']])
    })

    it('gives no correspondences for an empty context', () => {
        const context = { elements: [], correspondences: [] }

        expect(hubContextToCorrespondences(context, graph(element('e', 'Entity')))).toEqual([])
    })
})
