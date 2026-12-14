import type { CorrespondenceEdge, ModelElementNode } from '../types/inconsistency-context.ts'
import type { Correspondence, ModelElement, ModelGraph } from './model-graph.ts'

/**
 * Converts the correspondences of the Hub's inconsistency context into correspondences between
 * the elements of a model graph, such as the graph of the Hub's model snapshot. Each end is
 * matched by URI, then by class and a name in its display name, then by class alone; unknown
 * ends, links of an element to itself and repeated pairs are skipped.
 */
export function hubContextToCorrespondences(
    context: { elements: ModelElementNode[]; correspondences: CorrespondenceEdge[] },
    graph: ModelGraph,
): Correspondence[] {
    const nodesById = new Map(context.elements.map((node) => [node.id, node]))
    const correspondences: Correspondence[] = []
    const seen = new Set<string>()

    for (const edge of context.correspondences) {
        const source = findElement(nodesById.get(edge.sourceId), graph.elements)
        const target = findElement(nodesById.get(edge.targetId), graph.elements)
        if (!source || !target || source.id === target.id) continue

        // The same key for both directions; code-unit order, as ids are compared, not shown.
        const key =
            source.id < target.id ? `${source.id}|${target.id}` : `${target.id}|${source.id}`
        if (seen.has(key)) continue
        seen.add(key)

        correspondences.push({
            sourceId: source.id,
            targetId: target.id,
            sourceLabel: edge.sourceLabel,
            targetLabel: edge.targetLabel,
        })
    }

    return correspondences
}

function findElement(
    node: ModelElementNode | undefined,
    elements: ModelElement[],
): ModelElement | undefined {
    if (!node) return undefined

    const ofClass = elements.filter((element) => element.eClass === node.eClassName)
    const displayName = node.displayName.toLowerCase()
    return (
        (node.uri ? elements.find((element) => element.uri === node.uri) : undefined) ??
        ofClass.find(
            (element) => hasName(element) && displayName.includes(element.label.toLowerCase()),
        ) ??
        ofClass[0]
    )
}

function hasName(element: ModelElement): boolean {
    return element.label.trim() !== '' && element.label !== 'null'
}
