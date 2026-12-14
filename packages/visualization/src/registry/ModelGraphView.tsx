import { Typography } from '@mui/material'
import type { ModelGraph } from '@vitruv-tools/devwebhub-model'
import { getRenderer } from './registry.ts'
import type { RenderOptions } from './renderer.ts'

type Props = RenderOptions & {
    /** Name of a registered renderer. */
    renderer: string
    graph: ModelGraph
}

/** Renders a model graph with a registered renderer (spec 007 FR-012). */
export function ModelGraphView({ renderer: name, graph, ...options }: Props) {
    const renderer = getRenderer(name)
    if (!renderer) {
        return <Typography color="error">No renderer named "{name}" is registered.</Typography>
    }
    return renderer.render(graph, options)
}
