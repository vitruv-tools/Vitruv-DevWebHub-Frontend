import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'
import { recordRequests } from '../../../../../../src/test-helper/request-recorder.ts'
import type { OpenInconsistency } from '../../../types/open-inconsistency.ts'
import {
    getInconsistencyContext,
    getInconsistencyModelSnapshot,
} from '../../../api/inconsistency-api.ts'
import { createHubClient } from '../../../api/hub-client.ts'
import { FilesChangedTab } from './FilesChangedTab.tsx'

vi.mock('../../../api/inconsistency-api.ts', () => ({
    getInconsistencyContext: vi.fn(),
    getInconsistencyModelSnapshot: vi.fn(),
}))
vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

type Snapshot = Awaited<ReturnType<typeof getInconsistencyModelSnapshot>>

const client = {} as ApiClient

function inconsistency(id: string): OpenInconsistency {
    return {
        id,
        title: `Issue ${id}`,
        vsumId: 'vsum',
        taskId: 'task',
        viewId: 'view',
        state: 'OPEN',
    }
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (error: unknown) => void
    const promise = new Promise<T>((res, rej) => {
        resolve = res
        reject = rej
    })
    return { promise, resolve, reject }
}

describe('FilesChangedTab', () => {
    beforeEach(() => {
        vi.mocked(getInconsistencyContext).mockReturnValue(new Promise(() => {}))
    })

    afterEach(() => {
        vi.resetAllMocks()
    })

    it('shows a loading state, then the error when the snapshot has no metamodel', async () => {
        vi.mocked(getInconsistencyModelSnapshot).mockResolvedValue({} as Snapshot)

        render(<FilesChangedTab inconsistency={inconsistency('a')} client={client} />)

        expect(screen.getByText('Loading model snapshot…')).toBeTruthy()
        expect(
            await screen.findByText('VSUM metamodel name is missing on the snapshot'),
        ).toBeTruthy()
    })

    it('shows loading again and ignores the stale snapshot when the inconsistency changes', async () => {
        const first = deferred<Snapshot>()
        const second = deferred<Snapshot>()
        vi.mocked(getInconsistencyModelSnapshot)
            .mockReturnValueOnce(first.promise)
            .mockReturnValueOnce(second.promise)

        const { rerender } = render(
            <FilesChangedTab inconsistency={inconsistency('a')} client={client} />,
        )
        rerender(<FilesChangedTab inconsistency={inconsistency('b')} client={client} />)
        expect(screen.getByText('Loading model snapshot…')).toBeTruthy()

        await act(async () => second.reject(new Error('Snapshot b failed')))
        await act(async () => first.reject(new Error('Snapshot a failed')))

        expect(screen.getByText('Snapshot b failed')).toBeTruthy()
        expect(screen.queryByText('Snapshot a failed')).toBeNull()
        expect(getInconsistencyModelSnapshot).toHaveBeenLastCalledWith(client, 'b')
    })

    // Spec 007 T087: the requests of loadHubModel stay the same with the generated client.
    describe('with the client the Hub creates', () => {
        const ecorePackage = {
            name: 'demo',
            nsURI: 'http://demo',
            nsPrefix: 'demo',
            eClassifiers: [{ type: 'ecore:EClass', name: 'Root' }],
        }
        const snapshot = {
            inconsistencyId: 'a',
            vsumId: 'vsum',
            metamodelName: 'demo',
            encodedResourceSet: JSON.stringify([
                { uri: '/root.model', content: { _id: '/', eClass: 'http://demo#//Root' } },
            ]),
        }
        const json = (body: unknown) =>
            new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

        /** As InconsistencyHubPage creates it, with its error callback. */
        function hubClient(onError: (message: string) => void) {
            return createHubClient('http://localhost:8000/api', onError)
        }

        beforeEach(async () => {
            const actual = await vi.importActual<
                typeof import('../../../api/inconsistency-api.ts')
            >('../../../api/inconsistency-api.ts')
            vi.mocked(getInconsistencyModelSnapshot).mockImplementation(
                actual.getInconsistencyModelSnapshot,
            )
        })

        afterEach(() => {
            vi.unstubAllGlobals()
        })

        it('loads the snapshot, then the Ecore models of its metamodel', async () => {
            const requests = recordRequests((request) =>
                json(request.url.endsWith('/model') ? snapshot : [ecorePackage]),
            )
            const onError = vi.fn()

            render(
                <FilesChangedTab inconsistency={inconsistency('a')} client={hubClient(onError)} />,
            )

            await waitFor(() => expect(screen.queryByText('Loading model snapshot…')).toBeNull())
            expect(requests).toEqual(
                ['/v1/inconsistencies/a/model', '/v1/metamodels/demo/ecore-models'].map((path) => ({
                    method: 'GET',
                    url: `http://localhost:8000/api${path}`,
                    headers: {},
                    body: undefined,
                })),
            )
            expect(onError).not.toHaveBeenCalled()
        })

        it('shows and reports the response text when the Ecore models fail to load', async () => {
            recordRequests((request) =>
                request.url.endsWith('/model')
                    ? json(snapshot)
                    : new Response('Metamodel demo is unknown', { status: 404 }),
            )
            const onError = vi.fn()

            render(
                <FilesChangedTab inconsistency={inconsistency('a')} client={hubClient(onError)} />,
            )

            expect(await screen.findByText('Metamodel demo is unknown')).toBeTruthy()
            expect(onError.mock.calls).toEqual([['Metamodel demo is unknown']])
        })
    })
})
