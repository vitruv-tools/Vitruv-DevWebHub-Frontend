// The elements and correspondences of the Hub's inconsistency context
// (`GET /v1/inconsistencies/{id}/context`), here so that `model` converts them without depending
// on the Hub (spec 007 T099, contracts/visualization.md).

export type ModelElementNode = {
    id: string
    displayName: string
    eClassName: string
    metamodelName: string
    uri: string
    role: string
    parentId?: string | null
}

export type CorrespondenceEdge = {
    sourceId: string
    targetId: string
    sourceLabel: string
    targetLabel: string
}
