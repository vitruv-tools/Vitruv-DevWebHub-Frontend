import { useMemo } from 'react'
import {
    type ModelGraph,
    type TreeNode,
    modelElementShortLabel,
} from '@vitruv-tools/devwebhub-model'
import type { RenderOptions } from '../registry/renderer.ts'
import { CustomTreeView } from './CustomTreeView.tsx'

/** The model as a tree: elements under their containers, from the start elements. */
export function ModelTree({
    graph,
    startIds,
    highlights,
    onSelect,
}: RenderOptions & { graph: ModelGraph }) {
    const items = useMemo(() => toTreeNodes(graph, startIds), [graph, startIds])

    return (
        <CustomTreeView
            items={items}
            selectedItem={highlights?.selected?.[0]}
            onSelectItem={(id) => {
                if (id) onSelect?.(id)
            }}
            highlightedItemIds={highlights?.affected}
            rootHighlightItemId={highlights?.primary?.[0]}
            rootHighlightItemIds={highlights?.primary}
            defaultExpandAll
        />
    )
}

function toTreeNodes(graph: ModelGraph, startIds: string[] | undefined): TreeNode[] {
    const elementsById = new Map(graph.elements.map((element) => [element.id, element]))
    const childIds = new Map<string, string[]>()
    for (const { sourceId, targetId, containment } of graph.references) {
        if (containment) childIds.set(sourceId, [...(childIds.get(sourceId) ?? []), targetId])
    }

    // Each id once: the tree view fails on repeated ids.
    const placed = new Set<string>()
    function toNode(id: string): TreeNode[] {
        const element = elementsById.get(id)
        if (!element || placed.has(id)) return []
        placed.add(id)
        return [
            {
                id,
                label: modelElementShortLabel(element),
                children: (childIds.get(id) ?? []).flatMap(toNode),
            },
        ]
    }

    const roots =
        startIds ?? graph.elements.filter((element) => !element.parentId).map(({ id }) => id)
    return roots.flatMap(toNode)
}
