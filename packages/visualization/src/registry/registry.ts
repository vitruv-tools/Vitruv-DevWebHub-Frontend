import type { Renderer } from './renderer.ts'

const renderers = new Map<string, Renderer>()

/** Adds a renderer; its name must not be registered yet. */
export function registerRenderer(renderer: Renderer): void {
    if (renderers.has(renderer.name)) {
        throw new Error(`A renderer named "${renderer.name}" is already registered`)
    }
    renderers.set(renderer.name, renderer)
}

export function getRenderer(name: string): Renderer | undefined {
    return renderers.get(name)
}

/** The registered renderers, in the order of registration. */
export function listRenderers(): Renderer[] {
    return [...renderers.values()]
}
