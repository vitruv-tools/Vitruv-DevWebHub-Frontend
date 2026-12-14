export { EcoreModelApiToStructuredConverter } from './converter/ecore-model-api-to-structured-converter.ts'
export { ResourcesApiToStructuredConverter } from './converter/resources-api-to-structured-converter.ts'
export { ResourcesStructuredToApiConverter } from './converter/resources-structured-to-api-converter.ts'
export {
    colorOfInputErrorSeverity,
    getTypeOutput,
    modelElementShortLabel,
    structuredResourceLabel,
    structuredResourceShortLabel,
} from './helpers/display-helpers.ts'
export {
    findStructuredResourceById,
    getAllStructuredResources,
    getTypesToStructuresResources,
    match,
} from './helpers/structured-resource-helpers.ts'
export type {
    ApiEcoreModelClassifier,
    ApiEcoreModelFeature,
    ApiEcoreModelPackage,
} from './types/api-ecore-model.ts'
export type {
    SelectableObjectDto,
    SelectorDto,
    ViewTypeDto,
    VsumDto,
} from './types/api-vitruvius-model.ts'
export type {
    Correspondence,
    ModelAttribute,
    ModelElement,
    ModelGraph,
    ModelReference,
} from './model-graph/model-graph.ts'
export { hubContextToCorrespondences } from './model-graph/hub-context-to-correspondences.ts'
export { structuredToModelGraph } from './model-graph/structured-to-model-graph.ts'
export type { InputError, InputErrorSeverity } from './types/error.ts'
export type { CorrespondenceEdge, ModelElementNode } from './types/inconsistency-context.ts'
export {
    createLiteralId,
    ecorePrimitives,
    type StructuredEcoreClass,
    type StructuredEcoreModel,
    type StructuredEcorePackageEntry,
    type StructuredEcoreProperties,
    type StructuredEcorePropertyInfo,
    type StructuredLiteral,
} from './types/structured-ecore-model.ts'
export type {
    Property,
    ResourceSetInfo,
    StructuredAttribute,
    StructuredContainmentReference,
    StructuredResource,
    StructuredSimpleReference,
} from './types/structured-resource.ts'
export type { View, Vsum } from './types/structured-vitruvius-model.ts'
export type { TreeNode, TreeNodeOption } from './types/tree-node.ts'
