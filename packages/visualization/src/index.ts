import { registerRenderer } from './registry/registry.ts'
import { mermaidClassDiagram, modelTree } from './renderers.tsx'

export { ModelGraphView } from './registry/ModelGraphView.tsx'
export { getRenderer, listRenderers, registerRenderer } from './registry/registry.ts'
export type { Highlights, Renderer, RenderOptions } from './registry/renderer.ts'
export { CustomTreeView } from './tree/CustomTreeView.tsx'

registerRenderer(mermaidClassDiagram)
registerRenderer(modelTree)
