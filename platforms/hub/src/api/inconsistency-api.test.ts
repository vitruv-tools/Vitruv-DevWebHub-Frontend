import { afterEach, describe, expect, it, vi } from 'vitest'
import {
    buildInteractionResponse,
    type UserInteractionPayload,
} from '@vitruv-tools/devwebhub-interactions'
import { recordRequests } from '../../../../src/test-helper/request-recorder.ts'
import {
    addInconsistencyComment,
    getInconsistencyContext,
    getInconsistencyModelSnapshot,
    getOpenInconsistency,
    getTaskStatus,
    listInconsistencies,
    listInconsistencyComments,
    listInconsistencyViewUpdates,
    recordInconsistencyResolution,
    submitTaskInteraction,
} from './inconsistency-api.ts'
import { createHubClient } from './hub-client.ts'

const BASE_URL = 'http://localhost:8000/api'

const ECLASS = 'http://vitruv.tools/metamodels/change/interaction/1.0#//'

/** The client as InconsistencyHubPage creates it, with its error callback. */
function hubClient(onError: (message: string) => void = vi.fn()) {
    return createHubClient(BASE_URL, onError)
}

type Client = ReturnType<typeof hubClient>

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    })

const get = (path: string) => ({
    method: 'GET',
    url: `http://localhost:8000/api${path}`,
    headers: {},
    body: undefined,
})

const postJson = (path: string, body: string) => ({
    method: 'POST',
    url: `http://localhost:8000/api${path}`,
    headers: { 'content-type': 'application/json' },
    body,
})

describe('inconsistency-api', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    // Spec 007 T087: these requests stay the same when the Hub switches to the generated client.
    describe('sends the same requests', () => {
        it.each<[string, (client: Client) => Promise<unknown>, string]>([
            ['listInconsistencies (OPEN)', (c) => listInconsistencies(c), '/v1/inconsistencies'],
            [
                'listInconsistencies (ALL)',
                (c) => listInconsistencies(c, 'ALL'),
                '/v1/inconsistencies?state=ALL',
            ],
            [
                'getOpenInconsistency',
                (c) => getOpenInconsistency(c, 'abc'),
                '/v1/inconsistencies/abc',
            ],
            [
                'listInconsistencyComments',
                (c) => listInconsistencyComments(c, 'abc'),
                '/v1/inconsistencies/abc/comments',
            ],
            [
                'listInconsistencyViewUpdates',
                (c) => listInconsistencyViewUpdates(c, 'abc'),
                '/v1/inconsistencies/abc/view-updates',
            ],
            [
                'getInconsistencyContext',
                (c) => getInconsistencyContext(c, 'abc'),
                '/v1/inconsistencies/abc/context',
            ],
            [
                'getInconsistencyModelSnapshot',
                (c) => getInconsistencyModelSnapshot(c, 'abc'),
                '/v1/inconsistencies/abc/model',
            ],
            ['getTaskStatus', (c) => getTaskStatus(c, 't1'), '/v1/tasks/t1'],
        ])('%s', async (_, call, path) => {
            const requests = recordRequests(() => json({}))

            await call(hubClient())

            expect(requests).toEqual([get(path)])
        })

        it('addInconsistencyComment', async () => {
            const requests = recordRequests(() => json({ id: 'c1' }, 201))

            await addInconsistencyComment(hubClient(), 'abc', { author: 'demo', body: 'hello' })

            expect(requests).toEqual([
                postJson('/v1/inconsistencies/abc/comments', '{"author":"demo","body":"hello"}'),
            ])
        })

        it.each([
            [
                'with a comment',
                { resolvedBy: 'demo', choice: 'Keep', comment: 'ok' },
                '{"resolvedBy":"demo","choice":"Keep","comment":"ok"}',
            ],
            [
                'without a comment',
                { resolvedBy: 'demo', choice: 'Keep', comment: undefined },
                '{"resolvedBy":"demo","choice":"Keep"}',
            ],
        ])('recordInconsistencyResolution %s', async (_, body, sent) => {
            const requests = recordRequests(() => json({ id: 'abc' }))

            await recordInconsistencyResolution(hubClient(), 'abc', body)

            expect(requests).toEqual([postJson('/v1/inconsistencies/abc/resolution', sent)])
        })

        // The body the server parses as EMF JSON, byte for byte.
        it.each<[string, UserInteractionPayload, boolean | string | number | number[], string]>([
            [
                'confirmation',
                { eClass: `${ECLASS}ConfirmationUserInteraction`, message: 'Proceed?' },
                true,
                `{"eClass":"${ECLASS}ConfirmationUserInteraction","message":"Proceed?","confirmed":true}`,
            ],
            [
                'confirmation without message',
                { eClass: `${ECLASS}ConfirmationUserInteraction` },
                false,
                `{"eClass":"${ECLASS}ConfirmationUserInteraction","confirmed":false}`,
            ],
            [
                'notification',
                { eClass: `${ECLASS}NotificationUserInteraction`, message: 'Done' },
                true,
                `{"eClass":"${ECLASS}NotificationUserInteraction","message":"Done"}`,
            ],
            [
                'free text',
                { eClass: `${ECLASS}FreeTextUserInteraction`, message: 'Name?' },
                'a "b"',
                `{"eClass":"${ECLASS}FreeTextUserInteraction","message":"Name?","text":"a \\"b\\""}`,
            ],
            [
                'single selection',
                {
                    eClass: `${ECLASS}MultipleChoiceSingleSelectionUserInteraction`,
                    message: 'Pick one',
                    choices: ['A', 'B'],
                },
                1,
                `{"eClass":"${ECLASS}MultipleChoiceSingleSelectionUserInteraction","message":"Pick one","selectedIndex":1}`,
            ],
            [
                'multi selection',
                {
                    eClass: `${ECLASS}MultipleChoiceMultiSelectionUserInteraction`,
                    message: 'Pick some',
                    choices: ['A', 'B', 'C'],
                },
                [0, 2],
                `{"eClass":"${ECLASS}MultipleChoiceMultiSelectionUserInteraction","message":"Pick some","selectedIndices":[0,2]}`,
            ],
        ])('submitTaskInteraction sends a %s answer', async (_, interaction, value, sent) => {
            const requests = recordRequests()

            await submitTaskInteraction(
                hubClient(),
                't1',
                buildInteractionResponse(interaction, value),
            )

            expect(requests).toEqual([postJson('/v1/tasks/t1/interaction', sent)])
        })
    })

    describe('returns the response body', () => {
        it('lists inconsistencies', async () => {
            recordRequests(() => json([{ id: '1', state: 'RESOLVED' }]))

            const items = await listInconsistencies(hubClient(), 'ALL')

            expect(items).toEqual([{ id: '1', state: 'RESOLVED' }])
        })

        it('posts and lists comments', async () => {
            recordRequests((request) =>
                request.method === 'POST'
                    ? json({ id: 'c1', body: 'hello', author: 'demo' }, 201)
                    : json([{ id: 'c1', body: 'hello', author: 'demo' }]),
            )

            const created = await addInconsistencyComment(hubClient(), 'abc', { body: 'hello' })
            const listed = await listInconsistencyComments(hubClient(), 'abc')

            expect(created.body).toBe('hello')
            expect(listed).toHaveLength(1)
        })

        it('records resolution metadata', async () => {
            recordRequests(() =>
                json({ id: 'abc', state: 'RESOLVED', resolutionChoice: 'linkComponent' }),
            )

            const updated = await recordInconsistencyResolution(hubClient(), 'abc', {
                resolvedBy: 'demo',
                choice: 'linkComponent',
            })

            expect(updated.resolutionChoice).toBe('linkComponent')
        })

        it('lists view updates for the commits tab', async () => {
            recordRequests(() => json([{ id: 'u1', resourceSetLength: 12 }]))

            const updates = await listInconsistencyViewUpdates(hubClient(), 'abc')

            expect(updates[0].resourceSetLength).toBe(12)
        })

        it('loads the visualization context', async () => {
            recordRequests(() =>
                json({
                    inconsistencyId: 'abc',
                    vsumId: 'v1',
                    elements: [{ id: 'e1', displayName: 'Task Brake', role: 'source' }],
                    correspondences: [],
                }),
            )

            const context = await getInconsistencyContext(hubClient(), 'abc')

            expect(context.elements[0].displayName).toBe('Task Brake')
        })

        it('loads the persisted model snapshot', async () => {
            const encodedResourceSet = JSON.stringify([{ uri: 'x', content: { _id: '/' } }])
            recordRequests(() =>
                json({ inconsistencyId: 'abc', metamodelName: 'Ascet', encodedResourceSet }),
            )

            const snapshot = await getInconsistencyModelSnapshot(hubClient(), 'abc')

            expect(snapshot.metamodelName).toBe('Ascet')
            expect(JSON.parse(snapshot.encodedResourceSet)).toHaveLength(1)
        })

        it('loads the task status', async () => {
            recordRequests(() => json({ taskId: 't1', state: 'COMPLETED' }))

            const status = await getTaskStatus(hubClient(), 't1')

            expect(status.state).toBe('COMPLETED')
        })
    })

    // The page shows the client's error callback as an error notification; callers show the
    // message of the rejection and InconsistencyHubPage looks for 'not found' in it.
    describe('reports a failed request with the response text', () => {
        it.each<[string, (client: Client) => Promise<unknown>]>([
            ['listInconsistencies', (c) => listInconsistencies(c)],
            ['getTaskStatus', (c) => getTaskStatus(c, 't1')],
            ['getInconsistencyModelSnapshot', (c) => getInconsistencyModelSnapshot(c, 'abc')],
            [
                'recordInconsistencyResolution',
                (c) => recordInconsistencyResolution(c, 'abc', { resolvedBy: 'a', choice: 'b' }),
            ],
            [
                'submitTaskInteraction',
                (c) =>
                    submitTaskInteraction(
                        c,
                        't1',
                        buildInteractionResponse(
                            { eClass: `${ECLASS}ConfirmationUserInteraction` },
                            true,
                        ),
                    ),
            ],
        ])('%s', async (_, call) => {
            recordRequests(() => new Response('Task t1 not found', { status: 404 }))
            const onError = vi.fn()

            await expect(call(hubClient(onError))).rejects.toThrow('Task t1 not found')

            expect(onError.mock.calls).toEqual([['Task t1 not found']])
        })

        it('reports an empty response text as it is', async () => {
            recordRequests(() => new Response(null, { status: 500 }))
            const onError = vi.fn()

            await expect(listInconsistencies(hubClient(onError))).rejects.toThrow()

            expect(onError.mock.calls).toEqual([['']])
        })

        it('reports a network failure with its message', async () => {
            recordRequests(() => Promise.reject(new TypeError('Failed to fetch')))
            const onError = vi.fn()

            await expect(getTaskStatus(hubClient(onError), 't1')).rejects.toThrow('Failed to fetch')

            expect(onError.mock.calls).toEqual([['Failed to fetch']])
        })
    })
})
