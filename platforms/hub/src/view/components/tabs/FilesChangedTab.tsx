import { useCallback, useMemo, useState } from 'react'
import { useAsyncData, useOnChange, isNil } from '@vitruv-tools/devwebhub-ui-common'
import { Box, CircularProgress, Typography } from '@mui/material'
import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'
import {
    getInconsistencyContext,
    getInconsistencyModelSnapshot,
} from '../../../api/inconsistency-api.ts'
import type { InconsistencyContext, OpenInconsistency } from '../../../types/open-inconsistency.ts'
import {
    type ApiEcoreModelPackage,
    EcoreModelApiToStructuredConverter,
    ResourcesApiToStructuredConverter,
    type StructuredResource,
    getAllStructuredResources,
    hubContextToCorrespondences,
    structuredResourceLabel,
    structuredToModelGraph,
    type TreeNode,
} from '@vitruv-tools/devwebhub-model'
import { CustomTreeView, ModelGraphView } from '@vitruv-tools/devwebhub-visualization'
import {
    ecoreModelsForResourceSet,
    parseEncodedResourceSet,
} from '../../../helpers/model-snapshot-helpers.ts'
import { resolveInconsistencyHighlight } from '../../../helpers/inconsistency-highlight-helpers.ts'
import { enrichModelForInconsistency } from '../../../helpers/inconsistency-model-enrichment.ts'
import {
    linkedResourceIdsFor,
    resolveHubCorrespondencePairs,
} from '../../../helpers/snapshot-correspondences.ts'
import { CorrespondencePanel } from './CorrespondencePanel.tsx'

type Props = {
    inconsistency: OpenInconsistency
    client: ApiClient
}

function toReadOnlyTreeNodes(resources: StructuredResource[]): TreeNode[] {
    function convertOne(resource: StructuredResource): TreeNode {
        const children = resource.containmentReferences.flatMap((cref) => {
            if (isNil(cref.value)) {
                return []
            }
            const nested = Array.isArray(cref.value) ? cref.value : [cref.value]
            return nested.map(convertOne)
        })
        return {
            id: resource.id,
            label: structuredResourceLabel(resource),
            children,
        }
    }

    return resources.map(convertOne)
}

const panelSx = {
    border: 1,
    borderColor: 'divider',
    borderRadius: 1,
    overflow: 'auto',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
} as const

type HubModel = {
    structuredResources: StructuredResource[]
    metamodelName: string | null
    viewTypeName: string | null
}

const EMPTY_MODEL: HubModel = { structuredResources: [], metamodelName: null, viewTypeName: null }

async function loadHubModel(
    client: ApiClient,
    inconsistency: Pick<OpenInconsistency, 'id' | 'message' | 'title'>,
): Promise<HubModel> {
    const snapshot = await getInconsistencyModelSnapshot(client, inconsistency.id)

    const metamodel = snapshot.metamodelName
    if (!metamodel) {
        throw new Error('VSUM metamodel name is missing on the snapshot')
    }

    const resourceSet = parseEncodedResourceSet(snapshot.encodedResourceSet)
    if (resourceSet.length === 0) {
        throw new Error('Model snapshot contains no resources')
    }

    const { data } = await client.GET('/api/v1/metamodels/{name}/ecore-models', {
        params: { path: { name: metamodel } },
    })
    // The OpenAPI file declares a string, but the server sends the packages as a JSON array.
    const apiEcoreModelPackages = data as unknown as ApiEcoreModelPackage[]
    const ecoreModels = apiEcoreModelPackages.map((pkg) =>
        new EcoreModelApiToStructuredConverter().convert(pkg),
    )
    const sortedEcoreModels = ecoreModelsForResourceSet(resourceSet, ecoreModels)
    const converted = new ResourcesApiToStructuredConverter().convert(
        resourceSet as Parameters<ResourcesApiToStructuredConverter['convert']>[0],
        sortedEcoreModels,
    )

    return {
        structuredResources: enrichModelForInconsistency(converted, inconsistency),
        metamodelName: snapshot.metamodelName ?? null,
        viewTypeName: snapshot.viewTypeName ?? null,
    }
}

/** Loads the correspondences, falling back to an empty context with a note when that fails. */
async function loadContextOrFallback(
    client: ApiClient,
    inconsistency: Pick<OpenInconsistency, 'id' | 'vsumId' | 'vsumName'>,
): Promise<InconsistencyContext> {
    try {
        return await getInconsistencyContext(client, inconsistency.id)
    } catch {
        return {
            inconsistencyId: inconsistency.id,
            vsumId: inconsistency.vsumId,
            vsumName: inconsistency.vsumName,
            note: 'Correspondences could not be loaded.',
            elements: [],
            correspondences: [],
        }
    }
}

/**
 * Hub visualization: clickable model tree/diagram synced with navigable correspondences.
 */
export function FilesChangedTab({ inconsistency, client }: Props) {
    const { id, message, title, vsumId, vsumName } = inconsistency
    const {
        data: { structuredResources, metamodelName, viewTypeName },
        loading,
        error,
    } = useAsyncData(
        () => loadHubModel(client, { id, message, title }),
        [client, id, message, title],
        EMPTY_MODEL,
    )
    const { data: context } = useAsyncData(
        () => loadContextOrFallback(client, { id, vsumId, vsumName }),
        [client, id, vsumId, vsumName],
        null,
    )
    /** Blue diagram highlight only after an explicit user click/selection. */
    const [userSelectedResourceId, setUserSelectedResourceId] = useState<string | null>(null)

    useOnChange([client, id, message, title], () => {
        setUserSelectedResourceId(null)
    })

    const treeNodes = useMemo(() => toReadOnlyTreeNodes(structuredResources), [structuredResources])

    const highlight = useMemo(
        () => resolveInconsistencyHighlight(structuredResources, inconsistency),
        [structuredResources, inconsistency],
    )

    const correspondencePairs = useMemo(
        () => resolveHubCorrespondencePairs(structuredResources, context),
        [structuredResources, context],
    )

    const allResources = useMemo(
        () => getAllStructuredResources(structuredResources),
        [structuredResources],
    )

    const userSelectedResource = useMemo(
        () => allResources.find((res) => res.id === userSelectedResourceId),
        [allResources, userSelectedResourceId],
    )

    const linkedResources = useMemo(() => {
        if (!userSelectedResourceId) {
            return []
        }
        const linkedIds = linkedResourceIdsFor(userSelectedResourceId, correspondencePairs)
        const byId = new Map(allResources.map((res) => [res.id, res]))
        return linkedIds
            .map((id) => byId.get(id))
            .filter((res): res is StructuredResource => res != null)
    }, [userSelectedResourceId, correspondencePairs, allResources])

    const selectResource = useCallback((resourceId: string) => {
        setUserSelectedResourceId(resourceId)
    }, [])

    /** The diagram of the snapshot, from its resources, with the context's correspondences. */
    const diagram = useMemo(() => {
        const graph = structuredToModelGraph(structuredResources)
        const correspondences = context ? hubContextToCorrespondences(context, graph) : []
        return {
            graph: { ...graph, correspondences },
            startIds: structuredResources.map(({ id }) => id),
        }
    }, [structuredResources, context])

    const highlights = useMemo(
        () => ({
            primary: highlight.rootResourceIds,
            selected: userSelectedResourceId ? [userSelectedResourceId] : [],
        }),
        [highlight.rootResourceIds, userSelectedResourceId],
    )

    if (loading) {
        return (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 2 }}>
                <CircularProgress size={20} />
                <Typography color="text.secondary">Loading model snapshot…</Typography>
            </Box>
        )
    }

    if (error) {
        return (
            <Typography color="error" sx={{ p: 2 }}>
                {error}
            </Typography>
        )
    }

    if (structuredResources.length === 0) {
        return (
            <Typography color="text.secondary" sx={{ p: 2 }}>
                Model snapshot is empty. Park a new inconsistency from the editor (Update → dismiss
                prompt with X) after rebuilding the server so the model is captured at park time.
            </Typography>
        )
    }

    return (
        <Box
            sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                flex: 1,
                minHeight: { xs: 420, md: 520 },
                height: '100%',
            }}
        >
            {(metamodelName || viewTypeName) && (
                <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
                    {metamodelName}
                    {viewTypeName ? ` · view ${viewTypeName}` : ''}
                </Typography>
            )}

            <Box
                sx={{
                    flex: 1,
                    minHeight: { xs: 360, md: 480 },
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 220px) minmax(0, 1fr) 176px' },
                    gridTemplateRows: {
                        xs: 'minmax(110px, 140px) minmax(360px, 1fr) minmax(130px, 170px)',
                        lg: '1fr',
                    },
                    gap: 0.75,
                    overflow: 'hidden',
                }}
            >
                <Box
                    sx={{
                        ...panelSx,
                        minHeight: 0,
                        height: '100%',
                        maxWidth: 220,
                        width: '100%',
                        overflowX: 'hidden',
                        fontSize: '0.72rem',
                        '& .MuiTypography-root': { fontSize: 'inherit' },
                        '& .MuiTreeItem-label': { fontSize: '0.72rem', lineHeight: 1.25 },
                        '& .MuiTreeItem-content': { py: 0.15, minHeight: 24, maxWidth: '100%' },
                    }}
                >
                    <Typography
                        variant="caption"
                        sx={{
                            px: 0.75,
                            pt: 0.75,
                            pb: 0.25,
                            flexShrink: 0,
                            fontWeight: 600,
                            display: 'block',
                        }}
                    >
                        Model overview
                    </Typography>
                    <Box
                        sx={{
                            flex: 1,
                            minHeight: 0,
                            overflowY: 'auto',
                            overflowX: 'hidden',
                            maxWidth: '100%',
                        }}
                    >
                        <CustomTreeView
                            items={treeNodes}
                            selectedItem={userSelectedResourceId}
                            onSelectItem={(itemId) => {
                                if (itemId) {
                                    selectResource(itemId)
                                }
                            }}
                            defaultExpandAll
                            fitContainer
                            rootHighlightItemId={highlight.rootResourceId}
                            rootHighlightItemIds={highlight.rootResourceIds}
                        />
                    </Box>
                </Box>

                <Box
                    sx={{
                        ...panelSx,
                        minWidth: 0,
                        minHeight: 0,
                        height: '100%',
                        bgcolor: 'background.default',
                    }}
                >
                    <ModelGraphView
                        renderer="mermaid-class-diagram"
                        {...diagram}
                        highlights={highlights}
                        onSelect={selectResource}
                    />
                </Box>

                <Box sx={{ ...panelSx, minHeight: 0, height: '100%', overflow: 'auto' }}>
                    <CorrespondencePanel
                        selectedResource={userSelectedResource}
                        linkedResources={linkedResources}
                        userHasSelection={userSelectedResourceId != null}
                        onSelectResource={selectResource}
                    />
                </Box>
            </Box>

            <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                Red = inconsistency · click an element for blue selection and correspondences ·
                scroll to zoom · drag to pan
            </Typography>
        </Box>
    )
}
