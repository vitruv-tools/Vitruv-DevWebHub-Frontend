/**
 * The model graph that renderers take (spec 007 FR-012, contracts/visualization.md), in the shape
 * of the `core-api` records of spec 006 (contracts/core-api.md line 35).
 */
export type ModelGraph = {
    /** In traversal order. */
    elements: ModelElement[]
    /** The references of one source keep their declaration order and the order of their targets. */
    references: ModelReference[]
    correspondences: Correspondence[]
    /** Traversal stopped at the maximum number of elements. */
    truncated: boolean
}

export type ModelElement = {
    id: string
    /** Class name. */
    eClass: string
    /** Name of the element; empty when it has none. */
    label: string
    metamodel?: string
    uri?: string
    parentId?: string
    /** In the order of the class's attributes. */
    attributes: ModelAttribute[]
}

export type ModelAttribute = {
    name: string
    /** Declared Ecore type name, e.g. `EString`. */
    type: string
    many: boolean
    /** Absent when unset. */
    value?: string | string[]
}

export type ModelReference = {
    sourceId: string
    targetId: string
    name: string
    containment: boolean
}

export type Correspondence = {
    sourceId: string
    targetId: string
    sourceLabel?: string
    targetLabel?: string
}
