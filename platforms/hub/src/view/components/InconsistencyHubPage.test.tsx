import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import type { OpenInconsistency } from '../../types/open-inconsistency.ts'
import {
    getInconsistencyContext,
    getInconsistencyModelSnapshot,
    listInconsistencies,
} from '../../api/inconsistency-api.ts'
import { InconsistencyHubPage } from './InconsistencyHubPage.tsx'

const notify = vi.fn()
const knowledge = { knownMetamodels: [] as string[], openSettings: vi.fn() }

vi.mock('@vitruv-tools/devwebhub-shell', async () => ({
    ...(await vi.importActual<typeof import('@vitruv-tools/devwebhub-shell')>(
        '@vitruv-tools/devwebhub-shell',
    )),
    useNotify: () => notify,
    useAuth: () => ({ user: { username: 'bob', name: 'Bob' }, signOut: vi.fn() }),
    useModelKnowledge: () => knowledge,
}))
// A two-class metamodel: the snapshot's Root and System resources correspond (inferred pair).
const ecorePackage = {
    name: 'demo',
    nsURI: 'http://demo',
    nsPrefix: 'demo',
    eClassifiers: [
        { type: 'ecore:EClass', name: 'Root' },
        { type: 'ecore:EClass', name: 'System' },
    ],
}
vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))
vi.mock('../../api/inconsistency-api.ts', () => ({
    getInconsistencyContext: vi.fn(),
    getInconsistencyModelSnapshot: vi.fn(),
    listInconsistencies: vi.fn(),
    getTaskStatus: vi.fn(),
    interactionKey: vi.fn(),
    pollUntilCompleteOrNextInteraction: vi.fn(),
    recordInconsistencyResolution: vi.fn(),
    submitTaskInteraction: vi.fn(),
}))
vi.mock('./tabs/CommentsTab.tsx', () => ({ CommentsTab: () => <div>comments tab</div> }))
vi.mock('./tabs/CommitsTab.tsx', () => ({ CommitsTab: () => <div>commits tab</div> }))

function inconsistency(id: string, title: string, extra: Partial<OpenInconsistency> = {}) {
    return {
        id,
        title,
        vsumId: 'vsum',
        taskId: `task-${id}`,
        viewId: 'view',
        state: 'RESOLVED',
        ...extra,
    } satisfies OpenInconsistency
}

function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((res) => {
        resolve = res
    })
    return { promise, resolve }
}

function renderPage() {
    return render(<InconsistencyHubPage onBack={vi.fn()} />)
}

describe('InconsistencyHubPage', () => {
    beforeEach(() => {
        knowledge.knownMetamodels = []
        // The page creates the real client; its only own call here loads the Ecore models.
        recordRequests(() => new Response(JSON.stringify([ecorePackage])))
    })

    afterEach(() => {
        vi.mocked(listInconsistencies).mockReset()
        notify.mockReset()
        vi.unstubAllGlobals()
    })

    it('shows loading, then the open inconsistencies', async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([inconsistency('a1', 'Missing entity')])

        renderPage()

        expect(screen.getByText('Loading…')).toBeTruthy()
        expect(await screen.findByText('Missing entity')).toBeTruthy()
        expect(screen.queryByText('Loading…')).toBeNull()
        expect(vi.mocked(listInconsistencies).mock.calls[0][1]).toBe('OPEN')
    })

    it('notifies about a failed load and stops loading', async () => {
        vi.mocked(listInconsistencies).mockRejectedValue(new Error('Server down'))

        renderPage()

        await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('Server down', 'error'))
        expect(screen.queryByText('Loading…')).toBeNull()
        expect(screen.getByText('No inconsistencies for this filter.')).toBeTruthy()
    })

    it('shows loading when the filter changes and ignores the stale response', async () => {
        const open = deferred<OpenInconsistency[]>()
        const resolved = deferred<OpenInconsistency[]>()
        vi.mocked(listInconsistencies).mockImplementation((_client, filter) =>
            filter === 'OPEN' ? open.promise : resolved.promise,
        )

        renderPage()
        fireEvent.click(screen.getByText('Resolved'))
        expect(screen.getByText('Loading…')).toBeTruthy()

        await act(async () => {
            resolved.resolve([inconsistency('r1', 'Resolved one')])
        })
        await act(async () => {
            open.resolve([inconsistency('o1', 'Stale open one', { state: 'OPEN' })])
        })

        expect(screen.getByText('Resolved one')).toBeTruthy()
        expect(screen.queryByText('Stale open one')).toBeNull()
        expect(screen.queryByText('Loading…')).toBeNull()
    })

    it('reloads the list when refresh is clicked', async () => {
        vi.mocked(listInconsistencies)
            .mockResolvedValueOnce([inconsistency('a1', 'First version')])
            .mockResolvedValueOnce([inconsistency('a1', 'Second version')])

        renderPage()
        expect(await screen.findByText('First version')).toBeTruthy()

        fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))

        expect(await screen.findByText('Second version')).toBeTruthy()
        expect(listInconsistencies).toHaveBeenCalledTimes(2)
    })

    it('ignores a pending refresh once the filter changes', async () => {
        const refreshed = deferred<OpenInconsistency[]>()
        const resolved = deferred<OpenInconsistency[]>()
        vi.mocked(listInconsistencies)
            .mockResolvedValueOnce([inconsistency('o1', 'Open one', { state: 'OPEN' })])
            .mockReturnValueOnce(refreshed.promise)
            .mockReturnValueOnce(resolved.promise)

        renderPage()
        expect(await screen.findByText('Open one')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
        fireEvent.click(screen.getByText('Resolved'))

        await act(async () => {
            resolved.resolve([inconsistency('r1', 'Resolved one')])
        })
        await act(async () => {
            refreshed.resolve([inconsistency('o2', 'Stale open two', { state: 'OPEN' })])
        })

        expect(screen.getByText('Resolved one')).toBeTruthy()
        expect(screen.queryByText('Stale open two')).toBeNull()
        expect(screen.queryByText('Loading…')).toBeNull()
    })

    it('keeps the selection on the reloaded copy of the selected item', async () => {
        vi.mocked(listInconsistencies)
            .mockResolvedValueOnce([inconsistency('a1b2', 'Old title')])
            .mockResolvedValueOnce([inconsistency('a1b2', 'New title')])

        renderPage()
        fireEvent.click(await screen.findByText('Old title'))
        expect(screen.getByText('Old title#a1b2')).toBeTruthy()

        fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))

        expect(await screen.findByText('New title#a1b2')).toBeTruthy()
    })

    it('drops the selection once it is no longer visible', async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([
            inconsistency('a1b2', 'Amalthea issue', { involvedMetamodels: ['amalthea'] }),
            inconsistency('c3d4', 'Ascet issue', { involvedMetamodels: ['ascet'] }),
        ])
        const { rerender } = renderPage()

        fireEvent.click(screen.getByText('Relevant to me'))
        fireEvent.click(await screen.findByText('Amalthea issue'))
        expect(screen.getByText('Amalthea issue#a1b2')).toBeTruthy()

        knowledge.knownMetamodels = ['ascet']
        rerender(<InconsistencyHubPage onBack={vi.fn()} />)

        expect(screen.queryByText('Amalthea issue')).toBeNull()
        expect(screen.queryByText('Amalthea issue#a1b2')).toBeNull()
        expect(screen.getByText('Ascet issue')).toBeTruthy()
    })

    it("renders a resolved item's description and the correspondences of the selected element", async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([
            inconsistency('d1', 'Name differs', {
                message: 'The names differ.',
                interaction: {
                    eClass: 'MultipleChoiceSingleSelectionUserInteraction',
                    choices: ['Keep', 'Rename'],
                },
                resolvedBy: 'bob',
                resolutionChoice: 'Keep',
                resolutionComment: 'Looks fine',
            }),
        ])
        vi.mocked(getInconsistencyModelSnapshot).mockResolvedValue({
            inconsistencyId: 'd1',
            vsumId: 'vsum',
            metamodelName: 'demo',
            encodedResourceSet: JSON.stringify([
                { uri: '/root.model', content: { _id: '/', eClass: 'http://demo#//Root' } },
                { uri: '/system.model', content: { _id: '/', eClass: 'http://demo#//System' } },
            ]),
        })
        vi.mocked(getInconsistencyContext).mockRejectedValue(new Error('No context'))

        renderPage()
        fireEvent.click(await screen.findByText('Name differs'))

        expect(screen.getByText(/Resolved by: bob/).textContent).toBe(
            [
                'The names differ.',
                '\nOptions:',
                '1:  Keep',
                '2:  Rename',
                '',
                '— Resolution —',
                'Resolved by: bob',
                'Choice: Keep',
                'Comment: Looks fine',
            ].join('\n'),
        )

        fireEvent.click(screen.getByRole('tab', { name: 'Visualization' }))
        fireEvent.click(await screen.findByText('Root'))

        expect(screen.getByText('Correspondences')).toBeTruthy()
        expect(screen.getAllByText('Root')).toHaveLength(2)
        fireEvent.click(screen.getByRole('button', { name: 'System' }))
        expect(screen.getAllByText('System')).toHaveLength(2)
        expect(screen.getByRole('button', { name: 'Root' })).toBeTruthy()
    })

    it("notifies with the response text when one of the client's requests fails", async () => {
        recordRequests(() => new Response('Metamodel demo is unknown', { status: 404 }))
        vi.mocked(listInconsistencies).mockResolvedValue([inconsistency('d1', 'Name differs')])
        vi.mocked(getInconsistencyModelSnapshot).mockResolvedValue({
            inconsistencyId: 'd1',
            vsumId: 'vsum',
            metamodelName: 'demo',
            encodedResourceSet: JSON.stringify([{ uri: '/root.model', content: { _id: '/' } }]),
        })
        vi.mocked(getInconsistencyContext).mockRejectedValue(new Error('No context'))

        renderPage()
        fireEvent.click(await screen.findByText('Name differs'))
        fireEvent.click(screen.getByRole('tab', { name: 'Visualization' }))

        await vi.waitFor(() =>
            expect(notify).toHaveBeenCalledWith('Metamodel demo is unknown', 'error'),
        )
    })
})
