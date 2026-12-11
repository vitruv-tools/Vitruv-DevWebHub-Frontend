import { isNil, normalizeAsArray } from '@vitruv-tools/devwebhub-ui-common'
import type { StructuredAttribute, StructuredResource } from '../types/structured-resource.ts'
import { structuredResourceName } from '../helpers/display-helpers.ts'
import type { ModelAttribute, ModelElement, ModelGraph, ModelReference } from './model-graph.ts'

/**
 * Converts structured resources (the editor's view content, the Hub's model snapshot) into a
 * model graph. Elements are listed depth-first from the given resources, through the targets of
 * simple references and then the contained elements, each id once (its first occurrence).
 */
export function structuredToModelGraph(resources: StructuredResource[]): ModelGraph {
    const elements: ModelElement[] = []
    const references: ModelReference[] = []
    const visited = new Set<string>()

    function visit(res: StructuredResource) {
        if (visited.has(res.id)) return
        visited.add(res.id)
        elements.push(toElement(res))

        const outgoing = [
            ...res.simpleReferences.map((ref) => ({ ref, containment: false })),
            ...res.containmentReferences.map((ref) => ({ ref, containment: true })),
        ]
        for (const { ref, containment } of outgoing) {
            if (isNil(ref.value)) continue
            for (const target of normalizeAsArray(ref.value)) {
                visit(target)
                references.push({
                    sourceId: res.id,
                    targetId: target.id,
                    name: ref.info.name,
                    containment,
                })
            }
        }
    }

    resources.forEach(visit)

    return { elements, references, correspondences: [], truncated: false }
}

function toElement(res: StructuredResource): ModelElement {
    const element: ModelElement = {
        id: res.id,
        eClass: res.type.name,
        label: structuredResourceName(res.attributes) ?? '',
        attributes: res.attributes.map(toAttribute),
    }
    if (res.resourceSetInfo?.uri) element.uri = res.resourceSetInfo.uri
    if (res.parentId) element.parentId = res.parentId
    return element
}

function toAttribute(attr: StructuredAttribute): ModelAttribute {
    const attribute: ModelAttribute = {
        name: attr.info.name,
        type: attr.info.type.name,
        many: attr.info.isArray,
    }
    if (!isNil(attr.value)) attribute.value = attr.value
    return attribute
}
