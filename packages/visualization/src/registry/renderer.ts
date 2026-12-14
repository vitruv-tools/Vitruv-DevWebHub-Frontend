import type { ReactNode } from 'react'
import type { ModelGraph } from '@vitruv-tools/devwebhub-model'

/** Ids of model elements to emphasize (joint 004 FR-016). */
export type Highlights = {
    /** Chosen by the user. */
    selected?: string[]
    /** Where the inconsistency is. */
    primary?: string[]
    /** Also affected by the inconsistency. */
    affected?: string[]
}

export type RenderOptions = {
    /** Elements to start from, in order; default: the elements without a parent, in graph order. */
    startIds?: string[]
    highlights?: Highlights
    /** Called with the id of the element the user selects. */
    onSelect?: (elementId: string) => void
}

/** Shows a model graph; platforms select it by name (spec 007 FR-012). */
export type Renderer = {
    /** Unique among the registered renderers. */
    name: string
    /** Shown to users. */
    label: string
    render(graph: ModelGraph, options: RenderOptions): ReactNode
}
