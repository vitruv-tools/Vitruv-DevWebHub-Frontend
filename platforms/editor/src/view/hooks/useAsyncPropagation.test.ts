import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEditorApiClient } from '../../infra/editor-api-client.ts'
import { buildInteractionResponse } from '@vitruv-tools/devwebhub-interactions'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import { useAsyncPropagation } from './useAsyncPropagation.ts'

// Spec 007 T090: method, URL, headers and body of each call, as they go over the wire, so that
// the switch to the generated client (PR 6.3) can show the same requests.
const BASE = 'http://server.test/api'
const viewId = 'view-1'
const taskId = 'task-abc'

const confirmationInteraction = {
    eClass: 'http://vitruv.tools/change/interaction#//ConfirmationUserInteraction',
    message: 'Proceed with propagation?',
}

const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

/** Answers each `METHOD path` with the next of its responses; the last one repeats. */
function serve(responses: Record<string, unknown[]>) {
    return recordRequests((request) => {
        const key = `${request.method} ${request.url.slice(BASE.length)}`
        const queue = responses[key]
        if (!queue) throw new Error(`Unexpected request: ${key}`)
        const body = queue.length > 1 ? queue.shift() : queue[0]
        return body === null ? new Response(null, { status: 204 }) : json(body)
    })
}

const startAsync = (headers: Record<string, string>, body: string | undefined) => ({
    method: 'POST',
    url: `${BASE}/v1/views/${viewId}/apply-update/async`,
    headers,
    body,
})
const getStatus = { method: 'GET', url: `${BASE}/v1/tasks/${taskId}`, headers: {}, body: undefined }

describe('useAsyncPropagation', () => {
    afterEach(() => vi.unstubAllGlobals())

    const client = () => createEditorApiClient(BASE, vi.fn())

    it('polls until WAITING_USER_INTERACTION, submits response, then completes', async () => {
        const resultPayload = [{ uri: '/example.model' }]
        const requests = serve({
            [`POST /v1/views/${viewId}/apply-update/async`]: [{ taskId }],
            [`GET /v1/tasks/${taskId}`]: [
                { taskId, viewId, state: 'RUNNING' },
                {
                    taskId,
                    viewId,
                    state: 'WAITING_USER_INTERACTION',
                    interaction: confirmationInteraction,
                },
                { taskId, viewId, state: 'COMPLETED', result: JSON.stringify(resultPayload) },
            ],
            [`POST /v1/tasks/${taskId}/interaction`]: [null],
        })
        const { result } = renderHook(() => useAsyncPropagation(client()))

        let applyPromise: Promise<unknown>
        act(() => {
            applyPromise = result.current.applyUpdateAsync(viewId, [{ uri: '/example.model' }])
        })

        await waitFor(() => {
            expect(result.current.uiState.phase).toBe('interaction')
            expect(result.current.uiState.interaction).toEqual(confirmationInteraction)
        })

        const interactionResponse = buildInteractionResponse(confirmationInteraction, true)
        act(() => {
            result.current.submitInteractionResponse(interactionResponse)
        })

        await expect(applyPromise!).resolves.toEqual(resultPayload)
        expect(requests).toEqual([
            startAsync({ 'content-type': 'application/json' }, '[{"uri":"/example.model"}]'),
            getStatus,
            getStatus,
            {
                method: 'POST',
                url: `${BASE}/v1/tasks/${taskId}/interaction`,
                headers: { 'content-type': 'application/json' },
                body: '{"eClass":"http://vitruv.tools/change/interaction#//ConfirmationUserInteraction","message":"Proceed with propagation?","confirmed":true}',
            },
            getStatus,
        ])

        await waitFor(() => {
            expect(result.current.uiState).toEqual({ isActive: false, phase: 'idle' })
        })
    })

    it('starts the update without a body when there is no resource set', async () => {
        const requests = serve({
            [`POST /v1/views/${viewId}/apply-update/async`]: [{ taskId }],
            [`GET /v1/tasks/${taskId}`]: [{ taskId, viewId, state: 'COMPLETED', result: '[]' }],
        })
        const { result } = renderHook(() => useAsyncPropagation(client()))

        let resourceSet: unknown
        await act(async () => {
            resourceSet = await result.current.applyUpdateAsync(viewId)
        })

        expect(resourceSet).toEqual([])
        expect(requests).toEqual([startAsync({}, undefined), getStatus])
    })

    it('defers interaction without posting a response and keeps the task id', async () => {
        const inconsistencyId = 'inc-1'
        const requests = serve({
            [`POST /v1/views/${viewId}/apply-update/async`]: [{ taskId }],
            [`GET /v1/tasks/${taskId}`]: [
                {
                    taskId,
                    viewId,
                    state: 'WAITING_USER_INTERACTION',
                    interaction: confirmationInteraction,
                },
            ],
            [`POST /v1/tasks/${taskId}/inconsistent`]: [
                { id: inconsistencyId, taskId, viewId, state: 'OPEN', title: 'Proceed?' },
            ],
        })
        const { result } = renderHook(() => useAsyncPropagation(client()))

        let applyPromise: Promise<unknown>
        act(() => {
            applyPromise = result.current.applyUpdateAsync(viewId, [{ uri: '/example.model' }])
        })

        await waitFor(() => {
            expect(result.current.uiState.phase).toBe('interaction')
        })

        const applyRejected = expect(applyPromise!).rejects.toMatchObject({
            name: 'PropagationDeferredError',
            taskId,
            viewId,
        })

        let deferred
        await act(async () => {
            deferred = await result.current.deferPendingPropagation()
        })

        expect(deferred).toEqual({
            taskId,
            viewId,
            inconsistencyId,
            interaction: confirmationInteraction,
        })
        await applyRejected
        expect(requests).toEqual([
            startAsync({ 'content-type': 'application/json' }, '[{"uri":"/example.model"}]'),
            getStatus,
            {
                method: 'POST',
                url: `${BASE}/v1/tasks/${taskId}/inconsistent`,
                headers: {},
                body: undefined,
            },
        ])
    })
})
