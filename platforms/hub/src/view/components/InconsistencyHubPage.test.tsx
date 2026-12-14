import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import type { OpenInconsistency } from '../../types/open-inconsistency.ts'
import {
    getInconsistencyContext,
    getInconsistencyModelSnapshot,
    getOpenInconsistency,
    listInconsistencies,
} from '../../api/inconsistency-api.ts'
import { HubPlatform } from '../HubPlatform.tsx'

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
    getOpenInconsistency: vi.fn(),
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

function Address() {
    return <output aria-label="address">{useLocation().pathname}</output>
}

/** The Hub as the shell mounts it at `/hub/*`, with the current address shown for assertions. */
function hubAt(address: string) {
    return (
        <MemoryRouter initialEntries={[address]}>
            <Routes>
                <Route path="/hub/*" element={<HubPlatform />} />
            </Routes>
            <Address />
        </MemoryRouter>
    )
}

function renderPage(address = '/hub') {
    return render(hubAt(address))
}

function address() {
    return screen.getByRole('status', { name: 'address' }).textContent
}

describe('InconsistencyHubPage', { timeout: 20_000 }, () => {
    beforeEach(() => {
        knowledge.knownMetamodels = []
        // The page creates the real client; its only own call here loads the Ecore models.
        recordRequests(() => new Response(JSON.stringify([ecorePackage])))
    })

    afterEach(() => {
        vi.mocked(listInconsistencies).mockReset()
        vi.mocked(getOpenInconsistency).mockReset()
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
        rerender(hubAt('/hub'))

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

    it('gives the Visualization tab a full-height detail pane with a compact header', async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([
            inconsistency('d1', 'Name differs', { message: 'The names differ.' }),
        ])
        vi.mocked(getInconsistencyModelSnapshot).mockResolvedValue({
            inconsistencyId: 'd1',
            vsumId: 'vsum',
            metamodelName: 'demo',
            encodedResourceSet: JSON.stringify([{ uri: '/root.model', content: { _id: '/' } }]),
        })
        vi.mocked(getInconsistencyContext).mockRejectedValue(new Error('No context'))

        renderPage()
        fireEvent.click(await screen.findByText('Name differs'))

        // A resolved item opens on the Visualization tab. jsdom's 1024 px window gets the md sizes.
        const layout = () => {
            const description = screen.getByText('Description').parentElement!
            const pane = description.parentElement!
            return {
                pane: getComputedStyle(pane),
                title: getComputedStyle(screen.getByRole('heading', { level: 1 })),
                meta: getComputedStyle(screen.getByText(/vsum · created/).parentElement!),
                description: getComputedStyle(description),
                text: getComputedStyle(screen.getByText('The names differ.')),
                content: getComputedStyle(pane.lastElementChild!),
            }
        }
        const visualization = layout()
        expect(visualization.pane.flex).toBe('1 1 0%')
        expect(visualization.pane.minHeight).toBe('0px')
        expect(visualization.pane.maxWidth).toBe('none')
        expect(visualization.pane.height).toBe('100%')
        expect(visualization.pane.gap).toBe('8px')
        expect(visualization.title.fontSize).toBe('20px')
        expect(visualization.meta.marginTop).toBe('4px')
        expect(visualization.description.maxHeight).toBe('112px')
        expect(visualization.description.overflow).toBe('auto')
        expect(visualization.description.padding).toBe('8px')
        expect(visualization.text.fontSize).toBe('13.6px')
        expect(visualization.content.flex).toBe('1 1 0%')
        expect(visualization.content.display).toBe('flex')
        expect(visualization.content.overflow).toBe('hidden')
        expect(visualization.content.minHeight).toBe('520px')
        expect(screen.queryByText('Task task-d1')).toBeNull()

        fireEvent.click(screen.getByRole('tab', { name: 'Comments' }))

        const comments = layout()
        expect(comments.pane.flex).toBe('0 1 auto')
        expect(comments.pane.minHeight).toBe('auto')
        expect(comments.pane.maxWidth).toBe('960px')
        expect(comments.pane.height).toBe('auto')
        expect(comments.pane.gap).toBe('12px')
        expect(comments.title.fontSize).toBe('28px')
        expect(comments.meta.marginTop).toBe('8px')
        expect(comments.description.maxHeight).toBe('none')
        expect(comments.description.overflow).toBe('visible')
        expect(comments.description.padding).toBe('12px')
        expect(comments.text.fontSize).toBe('16px')
        expect(comments.content.flex).toBe('0 1 auto')
        expect(comments.content.display).toBe('block')
        expect(comments.content.overflow).toBe('visible')
        expect(comments.content.minHeight).toBe('auto')
        expect(screen.getByText('Task task-d1')).toBeTruthy()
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

/** Following an address takes several renders and requests; slow in a parallel test run. */
const FOLLOWED = { timeout: 5_000 }

describe('InconsistencyHubPage item addresses (joint 004 FR-019)', { timeout: 20_000 }, () => {
    afterEach(() => {
        vi.mocked(listInconsistencies).mockReset()
        vi.mocked(getOpenInconsistency).mockReset()
        notify.mockReset()
    })

    it('selects the item of /hub/items/<id> once the list shows it', async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([
            inconsistency('a1b2', 'First issue'),
            inconsistency('c3d4', 'Second issue'),
        ])

        renderPage('/hub/items/c3d4')

        expect(await screen.findByText('Second issue#c3d4', {}, FOLLOWED)).toBeTruthy()
        expect(address()).toBe('/hub/items/c3d4')
        expect(getOpenInconsistency).not.toHaveBeenCalled()
    })

    it('shows the address of the item the user selects, and /hub once the selection is dropped', async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([inconsistency('a1b2', 'First issue')])

        renderPage()
        fireEvent.click(await screen.findByText('First issue'))

        expect(screen.getByText('First issue#a1b2')).toBeTruthy()
        expect(address()).toBe('/hub/items/a1b2')

        fireEvent.click(screen.getByText('Failed'))

        expect(address()).toBe('/hub')
        expect(screen.queryByText('First issue#a1b2')).toBeNull()
    })

    it('switches the filter to the state of an item that the current list does not show', async () => {
        vi.mocked(listInconsistencies).mockImplementation(async (_client, filter) =>
            filter === 'RESOLVED' ? [inconsistency('r1', 'Resolved one')] : [],
        )
        vi.mocked(getOpenInconsistency).mockResolvedValue(inconsistency('r1', 'Resolved one'))

        renderPage('/hub/items/r1')

        expect(await screen.findByText('Resolved one#r1', {}, FOLLOWED)).toBeTruthy()
        expect(vi.mocked(getOpenInconsistency).mock.calls[0][1]).toBe('r1')
        expect(vi.mocked(listInconsistencies).mock.calls.at(-1)![1]).toBe('RESOLVED')
        expect(address()).toBe('/hub/items/r1')
    })

    it('shows the list with an error notification for an unknown item', async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([inconsistency('a1b2', 'First issue')])
        vi.mocked(getOpenInconsistency).mockRejectedValue(new Error('Not Found'))

        renderPage('/hub/items/missing')

        await vi.waitFor(
            () =>
                expect(notify).toHaveBeenCalledWith(
                    'Inconsistency missing was not found.',
                    'error',
                ),
            FOLLOWED,
        )
        await vi.waitFor(() => expect(address()).toBe('/hub'), FOLLOWED)
        expect(screen.getByText('First issue')).toBeTruthy()
        expect(screen.queryByText('First issue#a1b2')).toBeNull()
    })

    it('reloads the list for an item of the current filter and reports it if the list still lacks it', async () => {
        vi.mocked(listInconsistencies).mockResolvedValue([])
        vi.mocked(getOpenInconsistency).mockResolvedValue(
            inconsistency('o9', 'Open nine', { state: 'OPEN' }),
        )

        renderPage('/hub/items/o9')

        await vi.waitFor(
            () => expect(notify).toHaveBeenCalledWith('Inconsistency o9 was not found.', 'error'),
            FOLLOWED,
        )
        expect(listInconsistencies).toHaveBeenCalledTimes(2)
        expect(vi.mocked(listInconsistencies).mock.calls[1][1]).toBe('OPEN')
        await vi.waitFor(() => expect(address()).toBe('/hub'), FOLLOWED)
    })
})
