import {
    type ModelElement,
    type ModelGraph,
    type ModelReference,
    modelElementShortLabel,
} from '@vitruv-tools/devwebhub-model'
import { isNil, randomString, truncate } from '@vitruv-tools/devwebhub-ui-common'
export type MermaidHighlightOptions = {
    /** Inconsistency root — red highlight (single; also used when {@link rootResourceIds} is empty). */
    rootResourceId?: string | null
    /** Multiple inconsistency roots — all get a red ring (e.g. several unnamed entities). */
    rootResourceIds?: string[] | null
    /** User selection — vibrant blue highlight. */
    selectedResourceId?: string | null
}

/**
 * Converts a model graph into a Mermaid.js class diagram definition. From each start element it
 * defines every reachable class once, depth-first through the references of an element in their
 * order, and adds each reference after its target.
 */
export class ModelGraphToMermaidConverter {
    private readonly maxLength = 20

    private mermaidIds: { [actualId: string]: string } = {}
    private usedMermaidIds = new Set<string>()
    private elementsById = new Map<string, ModelElement>()
    private referencesBySource = new Map<string, ModelReference[]>()

    private typeDefinitions: string[] = []
    private referenceDefinitions: string[] = []

    /**
     * @param startIds Elements to start from, in order; default: the elements without a parent, in
     * graph order.
     */
    convert(graph: ModelGraph, startIds?: string[]): string {
        this.mermaidIds = {}
        this.usedMermaidIds = new Set()
        this.typeDefinitions = []
        this.referenceDefinitions = []
        this.elementsById = new Map(graph.elements.map((element) => [element.id, element]))
        this.referencesBySource = new Map()
        for (const reference of graph.references) {
            const outgoing = this.referencesBySource.get(reference.sourceId) ?? []
            outgoing.push(reference)
            this.referencesBySource.set(reference.sourceId, outgoing)
        }

        const starts =
            startIds ??
            graph.elements.filter((element) => isNil(element.parentId)).map(({ id }) => id)
        for (const id of starts) {
            this.fillDefinitions(id)
        }

        const typeString = this.typeDefinitions.join('\n\n')
        const referenceString = this.referenceDefinitions.join('\n\n')

        return 'classDiagram\n' + typeString + '\n\n' + referenceString
    }

    getResourceIdToMermaidIdMap(): Record<string, string> {
        return { ...this.mermaidIds }
    }

    private fillDefinitions(id: string) {
        const element = this.elementsById.get(id)
        if (isNil(element) || !isNil(this.mermaidIds[id])) return

        this.addTypeDefinition(element)

        for (const reference of this.referencesBySource.get(id) ?? []) {
            this.fillDefinitions(reference.targetId)

            const arrow = reference.containment ? '*--' : '-->'
            const refDefinition = `${this.getOrPutMermaidId(id)} ${arrow} ${this.getOrPutMermaidId(reference.targetId)} : ${reference.name}`
            this.referenceDefinitions.push(refDefinition)
        }
    }

    private addTypeDefinition(element: ModelElement) {
        const attributesDefinition = element.attributes
            .map((attr) => {
                return `${attr.name} : ${attr.type} = ${this.getAttributeValueOutput(attr.value)}`
            })
            .join('\n')

        const typeDefinition = `class ${this.getObjectHeader(element)} {\n${attributesDefinition}\n}`

        this.typeDefinitions.push(typeDefinition)
    }

    private getObjectHeader(element: ModelElement) {
        return `${this.getOrPutMermaidId(element.id)}["${modelElementShortLabel(element, this.maxLength)}"]`
    }

    private getAttributeValueOutput(value: string | string[] | undefined): string {
        if (isNil(value)) {
            return 'null'
        }

        const output = Array.isArray(value)
            ? `[${truncate(value.join(','), this.maxLength)}]`
            : truncate(value, this.maxLength)
        return `${output}`
    }

    private getOrPutMermaidId(actualId: string): string {
        if (isNil(this.mermaidIds[actualId])) {
            const sanitized = actualId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)
            const candidate = sanitized ? `n${sanitized}` : randomString(12)
            // Ids that differ only in removed or cut-off characters get a numeric suffix. It must not
            // start with `-`: groupIdMatchesMermaidId (mermaid-highlight-overlays.ts) matches SVG
            // groups by `classId-${mermaidId}-`, so `n1-2` would also match `n1`.
            let mermaidId = candidate
            let suffix = 2
            while (this.usedMermaidIds.has(mermaidId)) {
                mermaidId = `${candidate}x${suffix}`
                suffix++
            }
            this.usedMermaidIds.add(mermaidId)
            this.mermaidIds[actualId] = mermaidId
        }
        return this.mermaidIds[actualId]
    }
}
