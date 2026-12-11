import { useCallback, useRef, useState } from 'react'
import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'
import {
    type DeferredPropagation,
    isPropagationDeferredError,
    PropagationDeferredError,
    type PropagationTaskStatus,
    type PropagationUiState,
    type UserInteractionPayload,
} from '@vitruv-tools/devwebhub-interactions'

const POLL_INTERVAL_MS = 500
const MAX_POLL_ATTEMPTS = 120

const IDLE_STATE: PropagationUiState = { isActive: false, phase: 'idle' }

/**
 * Runs async change propagation: start task → poll status → handle user interactions → return resource set.
 */
export function useAsyncPropagation(client: ApiClient) {
    const [uiState, setUiState] = useState<PropagationUiState>(IDLE_STATE)
    const interactionResolverRef = useRef<((responseJson: string) => void) | null>(null)
    const interactionRejecterRef = useRef<((error: Error) => void) | null>(null)
    const activeTaskRef = useRef<{ taskId: string; viewId: string } | null>(null)
    const pendingInteractionRef = useRef<UserInteractionPayload | undefined>(undefined)

    async function startAsyncUpdate(viewId: string, resourceSet?: unknown): Promise<string> {
        const { data } = await client.POST('/api/v1/views/{viewId}/apply-update/async', {
            params: { path: { viewId } },
            body: resourceSet as any,
        })
        return data!.taskId!
    }

    async function getTaskStatus(taskId: string): Promise<PropagationTaskStatus> {
        const { data } = await client.GET('/api/v1/tasks/{taskId}', {
            params: { path: { taskId } },
        })
        return data as PropagationTaskStatus
    }

    async function submitTaskInteraction(taskId: string, interactionJson: string): Promise<void> {
        await client.POST('/api/v1/tasks/{taskId}/interaction', {
            params: { path: { taskId } },
            body: interactionJson,
            // Already JSON: sent as it is, not encoded again as a JSON string.
            bodySerializer: (body) => body,
        })
    }

    function waitForInteraction(
        taskId: string,
        viewId: string,
        interaction: UserInteractionPayload,
    ): Promise<string> {
        pendingInteractionRef.current = interaction
        return new Promise((resolve, reject) => {
            interactionResolverRef.current = resolve
            interactionRejecterRef.current = reject
            setUiState({
                isActive: true,
                phase: 'interaction',
                interaction,
                taskId,
                viewId,
            })
        })
    }

    const submitInteractionResponse = useCallback((responseJson: string) => {
        interactionResolverRef.current?.(responseJson)
        interactionResolverRef.current = null
        interactionRejecterRef.current = null
        pendingInteractionRef.current = undefined
        const active = activeTaskRef.current
        setUiState({
            isActive: true,
            phase: 'running',
            statusMessage: 'Resuming propagation…',
            taskId: active?.taskId,
            viewId: active?.viewId,
        })
    }, [])

    const deferPendingPropagation = useCallback(async (): Promise<DeferredPropagation | null> => {
        const active = activeTaskRef.current
        if (active == null) {
            return null
        }

        const { data: body } = await client.POST('/api/v1/tasks/{taskId}/inconsistent', {
            params: { path: { taskId: active.taskId } },
        })

        const snapshot: DeferredPropagation = {
            taskId: active.taskId,
            viewId: active.viewId,
            inconsistencyId: body!.id,
            interaction: pendingInteractionRef.current,
        }

        const reject = interactionRejecterRef.current
        interactionResolverRef.current = null
        interactionRejecterRef.current = null
        pendingInteractionRef.current = undefined
        setUiState(IDLE_STATE)
        const deferredError = new PropagationDeferredError(snapshot.taskId, snapshot.viewId)
        queueMicrotask(() => reject?.(deferredError))
        return snapshot
    }, [client])

    async function pollUntilComplete(taskId: string): Promise<any[]> {
        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
            const status = await getTaskStatus(taskId)

            if (status.state === 'COMPLETED') {
                if (!status.result) {
                    throw new Error('Propagation completed without a result')
                }
                return JSON.parse(status.result)
            }

            if (status.state === 'FAILED') {
                throw new Error(status.error ?? 'Change propagation failed')
            }

            if (status.state === 'INCONSISTENT') {
                throw new PropagationDeferredError(taskId, status.viewId)
            }

            if (status.state === 'WAITING_USER_INTERACTION') {
                if (status.interaction) {
                    const responseJson = await waitForInteraction(
                        taskId,
                        status.viewId,
                        status.interaction,
                    )
                    await submitTaskInteraction(taskId, responseJson)
                    continue
                }

                setUiState({
                    isActive: true,
                    phase: 'running',
                    statusMessage: 'Waiting for interaction prompt…',
                })
                await sleep(POLL_INTERVAL_MS)
                continue
            }

            setUiState({
                isActive: true,
                phase: 'running',
                statusMessage: `Propagating changes… (${status.state})`,
            })

            await sleep(POLL_INTERVAL_MS)
        }

        throw new Error('Propagation timed out while waiting for completion')
    }

    async function applyUpdateAsync(viewId: string, resourceSet?: unknown): Promise<any[]> {
        setUiState({
            isActive: true,
            phase: 'running',
            statusMessage: 'Starting propagation…',
            viewId,
        })
        try {
            const taskId = await startAsyncUpdate(viewId, resourceSet)
            activeTaskRef.current = { taskId, viewId }
            return await pollUntilComplete(taskId)
        } catch (error) {
            if (isPropagationDeferredError(error)) {
                throw error
            }
            throw error
        } finally {
            activeTaskRef.current = null
            pendingInteractionRef.current = undefined
            interactionResolverRef.current = null
            interactionRejecterRef.current = null
            setUiState(IDLE_STATE)
        }
    }

    return {
        uiState,
        applyUpdateAsync,
        submitInteractionResponse,
        deferPendingPropagation,
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}
