import type { Renderer } from './registry/renderer.ts'
import { MermaidClassDiagram } from './mermaid/MermaidClassDiagram.tsx'
import { ModelTree } from './tree/ModelTree.tsx'

// The renderers of this package (contracts/visualization.md); platforms select them by name.

export const mermaidClassDiagram: Renderer = {
    name: 'mermaid-class-diagram',
    label: 'Class diagram',
    render: (graph, options) => <MermaidClassDiagram graph={graph} {...options} />,
}

export const modelTree: Renderer = {
    name: 'model-tree',
    label: 'Model tree',
    render: (graph, options) => <ModelTree graph={graph} {...options} />,
}
