// Tests of the renderer registry (spec 007 FR-012, contracts/visualization.md).

import { describe, expect, it } from 'vitest'
import { getRenderer, listRenderers, registerRenderer } from '../index.ts'
import type { Renderer } from './renderer.ts'

function renderer(name: string): Renderer {
    return { name, label: `Label of ${name}`, render: () => null }
}

describe('renderer registry', () => {
    it('holds the renderers of the package, the class diagram first', () => {
        expect(listRenderers().map(({ name }) => name)).toEqual([
            'mermaid-class-diagram',
            'model-tree',
        ])
    })

    it('finds a registered renderer by name and lists it after the others', () => {
        const added = renderer('test-added')

        registerRenderer(added)

        expect(getRenderer('test-added')).toBe(added)
        expect(listRenderers().at(-1)).toBe(added)
    })

    it('rejects a second renderer with the same name and keeps the first', () => {
        const first = getRenderer('mermaid-class-diagram')

        expect(() => registerRenderer(renderer('mermaid-class-diagram'))).toThrow(
            /mermaid-class-diagram/,
        )
        expect(getRenderer('mermaid-class-diagram')).toBe(first)
    })

    it('gives nothing for an unknown name', () => {
        expect(getRenderer('test-unknown')).toBeUndefined()
    })
})
