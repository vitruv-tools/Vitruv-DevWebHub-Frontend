import { useMemo } from 'react'
import type { ModelGraph } from '@vitruv-tools/devwebhub-model'
import type { Highlights, RenderOptions } from '../registry/renderer.ts'
import { HubMermaidDiagram } from './HubMermaidDiagram.tsx'
import { Mermaid } from './Mermaid.tsx'

/**
 * The Mermaid class diagram (joint 002 FR-017): the editor's diagram with svg-pan-zoom, or the
 * Hub's diagram with rings and click selection when highlights or `onSelect` are given.
 */
export function MermaidClassDiagram({
    graph,
    startIds,
    highlights,
    onSelect,
}: RenderOptions & { graph: ModelGraph }) {
    const highlightOptions = useMemo(() => toHighlightOptions(highlights), [highlights])

    if (!highlights && !onSelect) {
        return <Mermaid graph={graph} startIds={startIds} />
    }
    return (
        <HubMermaidDiagram
            graph={graph}
            startIds={startIds}
            highlightOptions={highlightOptions}
            onSelectResource={onSelect}
        />
    )
}

/** Primary elements get the red ring, the first selected one the blue ring. */
function toHighlightOptions(highlights: Highlights | undefined) {
    if (!highlights) return undefined
    const primary = highlights.primary ?? []
    return {
        rootResourceId: primary[0] ?? null,
        rootResourceIds: primary,
        selectedResourceId: highlights.selected?.[0] ?? null,
    }
}
