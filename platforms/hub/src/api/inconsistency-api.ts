import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'
import type {
    PropagationTaskStatus,
    UserInteractionPayload,
} from '@vitruv-tools/devwebhub-interactions'
import type {
    InconsistencyComment,
    InconsistencyContext,
    InconsistencyListFilter,
    InconsistencyModelSnapshot,
    OpenInconsistency,
    ViewUpdateSummary,
} from '../types/open-inconsistency.ts'

const POLL_INTERVAL_MS = 500
const MAX_POLL_ATTEMPTS = 120

// The client throws ApiError for every failed request, so `data` is the parsed 2xx body. The
// Hub's own types stay the return types until the model types come from the OpenAPI file.

export async function listInconsistencies(
    client: ApiClient,
    state: InconsistencyListFilter = 'OPEN',
): Promise<OpenInconsistency[]> {
    const { data } = await client.GET('/api/v1/inconsistencies', {
        params: { query: state === 'OPEN' ? {} : { state } },
    })
    return data as OpenInconsistency[]
}

/** @deprecated Prefer listInconsistencies(client, 'OPEN') */
export async function listOpenInconsistencies(client: ApiClient): Promise<OpenInconsistency[]> {
    return listInconsistencies(client, 'OPEN')
}

export async function getOpenInconsistency(
    client: ApiClient,
    id: string,
): Promise<OpenInconsistency> {
    const { data } = await client.GET('/api/v1/inconsistencies/{id}', {
        params: { path: { id } },
    })
    return data as OpenInconsistency
}

export async function listInconsistencyComments(
    client: ApiClient,
    id: string,
): Promise<InconsistencyComment[]> {
    const { data } = await client.GET('/api/v1/inconsistencies/{id}/comments', {
        params: { path: { id } },
    })
    return data as InconsistencyComment[]
}

export async function addInconsistencyComment(
    client: ApiClient,
    id: string,
    body: { author?: string; body: string },
): Promise<InconsistencyComment> {
    const { data } = await client.POST('/api/v1/inconsistencies/{id}/comments', {
        params: { path: { id } },
        body,
    })
    return data as InconsistencyComment
}

export async function recordInconsistencyResolution(
    client: ApiClient,
    id: string,
    body: { resolvedBy: string; choice: string; comment?: string },
): Promise<OpenInconsistency> {
    const { data } = await client.POST('/api/v1/inconsistencies/{id}/resolution', {
        params: { path: { id } },
        body,
    })
    return data as OpenInconsistency
}

export async function listInconsistencyViewUpdates(
    client: ApiClient,
    id: string,
): Promise<ViewUpdateSummary[]> {
    const { data } = await client.GET('/api/v1/inconsistencies/{id}/view-updates', {
        params: { path: { id } },
    })
    return data as ViewUpdateSummary[]
}

export async function getInconsistencyContext(
    client: ApiClient,
    id: string,
): Promise<InconsistencyContext> {
    const { data } = await client.GET('/api/v1/inconsistencies/{id}/context', {
        params: { path: { id } },
    })
    return data as InconsistencyContext
}

export async function getInconsistencyModelSnapshot(
    client: ApiClient,
    id: string,
): Promise<InconsistencyModelSnapshot> {
    const { data } = await client.GET('/api/v1/inconsistencies/{id}/model', {
        params: { path: { id } },
    })
    return data as InconsistencyModelSnapshot
}

export async function getTaskStatus(
    client: ApiClient,
    taskId: string,
): Promise<PropagationTaskStatus> {
    const { data } = await client.GET('/api/v1/tasks/{taskId}', {
        params: { path: { taskId } },
    })
    return data as PropagationTaskStatus
}

export async function submitTaskInteraction(
    client: ApiClient,
    taskId: string,
    interactionJson: string,
): Promise<void> {
    await client.POST('/api/v1/tasks/{taskId}/interaction', {
        params: { path: { taskId } },
        body: interactionJson,
        // The body already is JSON text; JSON.stringify would send it as a JSON string.
        bodySerializer: (json: string) => json,
    })
}

export function interactionKey(interaction?: UserInteractionPayload | null): string {
    if (!interaction) {
        return ''
    }
    const choices = interaction.choices?.join('\u0001') ?? ''
    return `${interaction.eClass}\u0000${interaction.message ?? ''}\u0000${choices}`
}

/**
 * After an interaction was submitted, poll until the task completes, fails, or needs another
 * (different) answer. Ignores the prompt that was just answered until the worker moves on.
 */
export async function pollUntilCompleteOrNextInteraction(
    client: ApiClient,
    taskId: string,
    options?: {
        onProgress?: (message: string) => void
        answeredInteractionKey?: string
    },
): Promise<PropagationTaskStatus> {
    const answeredKey = options?.answeredInteractionKey ?? ''
    const onProgress = options?.onProgress

    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
        const status = await getTaskStatus(client, taskId)

        if (
            status.state === 'COMPLETED' ||
            status.state === 'FAILED' ||
            status.state === 'INCONSISTENT'
        ) {
            return status
        }

        if (status.state === 'WAITING_USER_INTERACTION') {
            if (status.interaction) {
                const nextKey = interactionKey(status.interaction)
                // Same prompt still visible while the worker consumes the answer — keep polling.
                if (answeredKey && nextKey === answeredKey && !status.interaction.validationError) {
                    onProgress?.('Resuming propagation…')
                    await sleep(POLL_INTERVAL_MS)
                    continue
                }
                return status
            }
            onProgress?.('Waiting for next interaction prompt…')
            await sleep(POLL_INTERVAL_MS)
            continue
        }

        onProgress?.(`Propagating changes… (${status.state})`)
        await sleep(POLL_INTERVAL_MS)
    }
    throw new Error('Timed out waiting for propagation to finish')
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}
