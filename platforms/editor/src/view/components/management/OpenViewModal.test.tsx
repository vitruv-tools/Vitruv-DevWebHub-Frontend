import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VsumDto } from '@vitruv-tools/devwebhub-model'
import {
    recordRequests,
    type RecordedRequest,
} from '../../../../../../src/test-helper/request-recorder.ts'
import { createEditorApiClient } from '../../../infra/editor-api-client.ts'
import { OpenViewModal } from './OpenViewModal.tsx'

// The client drops a trailing /api and requests /api/v1/..., so URLs are BASE_URL + /v1/....
const BASE_URL = 'http://vitruvius.test/api'

const first: VsumDto = { id: 'vsum-1', metamodelName: 'Families', name: 'First', description: '' }
const second: VsumDto = {
    id: 'vsum-2',
    metamodelName: 'Persons',
    name: 'Second',
    description: 'notes',
}
const created: VsumDto = {
    id: 'vsum-3',
    metamodelName: 'Persons',
    name: 'Third',
    description: 'new',
}

const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

/**
 * A server whose VSUM list grows with each POST /v1/vsums; records every request. The first
 * request of each key in `failOnce` gets status 400.
 */
function serve(failOnce: string[] = []) {
    const vsums = [first, second]
    const failing = new Set(failOnce)
    const responses: Record<string, () => unknown> = {
        'GET /v1/metamodels': () => ['Families', 'Persons'],
        'GET /v1/vsums': () => vsums,
        'POST /v1/vsums': () => {
            vsums.push(created)
            return created
        },
        'GET /v1/vsums/vsum-1/view-types': () => ['Family view'],
        'GET /v1/vsums/vsum-2/view-types': () => ['Person view', 'Address view'],
        'GET /v1/vsums/vsum-3/view-types': () => ['New view'],
        'POST /v1/vsums/vsum-1/view-types/Family%20view/selectors': () => ({
            id: 'selector-1',
            selectableObjects: [{ _id: 'obj-1', eClass: 'FamilyRegister' }],
        }),
    }
    return recordRequests((request) => {
        const key = `${request.method} ${request.url.slice(BASE_URL.length)}`
        if (failing.delete(key)) return new Response('Server busy', { status: 400 })
        if (!(key in responses)) throw new Error(`unexpected request ${key}`)
        return json(responses[key]())
    })
}

const get = (path: string): RecordedRequest => ({
    method: 'GET',
    url: BASE_URL + path,
    headers: {},
    body: undefined,
})

function renderModal() {
    const onSubmit = vi.fn()
    const onError = vi.fn()
    const client = createEditorApiClient(BASE_URL, onError)
    render(<OpenViewModal open onSubmit={onSubmit} client={client} />)
    return { onSubmit, onError }
}

const vsumButton = (name: string) => screen.findByRole('button', { name })
const isSelected = (button: HTMLElement) => button.classList.contains('Mui-selected')
const addButton = () => screen.getByTestId('AddIcon').closest('button')!

// Spec 007 T105: the VSUM column before it becomes the shell's VsumPicker (PR 8.1).
// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('OpenViewModal', { timeout: 20_000 }, () => {
    // jsdom has no Element.scrollTo; the modal scrolls to the newest column.
    beforeEach(() => {
        Element.prototype.scrollTo = vi.fn()
    })
    afterEach(() => {
        vi.unstubAllGlobals()
        localStorage.clear()
        delete (Element.prototype as Partial<Element>).scrollTo
    })

    it('walks from the VSUM list over view types and objects to opening the view', async () => {
        const requests = serve()
        const { onSubmit } = renderModal()

        fireEvent.click(await vsumButton('First'))
        fireEvent.click(await screen.findByRole('button', { name: 'Family view' }))
        fireEvent.click(await screen.findByRole('button', { name: 'FamilyRegister' }))

        expect(onSubmit).toHaveBeenCalledWith(first, 'selector-1', ['obj-1'])
        expect(requests).toEqual([
            get('/v1/metamodels'),
            get('/v1/vsums'),
            get('/v1/vsums/vsum-1/view-types'),
            {
                method: 'POST',
                url: `${BASE_URL}/v1/vsums/vsum-1/view-types/Family%20view/selectors`,
                headers: {},
                body: undefined,
            },
        ])
        expect(JSON.parse(localStorage.getItem('cached-view-config')!)).toEqual({
            vsumId: 'vsum-1',
            viewType: 'Family view',
            selectedObjectsEClasses: ['FamilyRegister'],
        })
    })

    it('lists the VSUMs of the server under a heading, none selected, with a create button', async () => {
        const requests = serve()
        renderModal()

        const buttons = [await vsumButton('First'), await vsumButton('Second')]

        expect(screen.getByText('VSUMs')).toBeTruthy()
        expect(buttons.some(isSelected)).toBe(false)
        expect(addButton()).toBeTruthy()
        expect(screen.queryByText('View Types')).toBeNull()
        await waitFor(() => expect(requests).toEqual([get('/v1/metamodels'), get('/v1/vsums')]))
    })

    it('loads the view types of the selected VSUM and switches them with the selection', async () => {
        const requests = serve()
        renderModal()

        fireEvent.click(await vsumButton('First'))
        await screen.findByRole('button', { name: 'Family view' })
        expect(screen.getByText('View Types')).toBeTruthy()
        expect(isSelected(await vsumButton('First'))).toBe(true)

        fireEvent.click(screen.getByRole('button', { name: 'Family view' }))
        await screen.findByText('Selectable Objects')

        fireEvent.click(await vsumButton('Second'))
        await screen.findByRole('button', { name: 'Address view' })
        expect(screen.getByRole('button', { name: 'Person view' })).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Family view' })).toBeNull()
        expect(screen.queryByText('Selectable Objects')).toBeNull()
        expect(isSelected(await vsumButton('Second'))).toBe(true)
        expect(isSelected(await vsumButton('First'))).toBe(false)

        expect(requests.map((r) => `${r.method} ${r.url.slice(BASE_URL.length)}`)).toEqual([
            'GET /v1/metamodels',
            'GET /v1/vsums',
            'GET /v1/vsums/vsum-1/view-types',
            'POST /v1/vsums/vsum-1/view-types/Family%20view/selectors',
            'GET /v1/vsums/vsum-2/view-types',
        ])
    })

    // Issue 65: the client reports the error, and the dialog can be used as before.
    it('reports failed requests once each and repeats them on the next click', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
        const selectors = 'POST /v1/vsums/vsum-1/view-types/Family%20view/selectors'
        serve(['GET /v1/vsums/vsum-1/view-types', selectors])
        const { onError, onSubmit } = renderModal()
        fireEvent.click(await vsumButton('Second'))
        await screen.findByRole('button', { name: 'Person view' })

        fireEvent.click(await vsumButton('First'))
        await waitFor(() => expect(onError.mock.calls).toEqual([['Server busy']]))
        expect(isSelected(await vsumButton('First'))).toBe(true)
        expect(screen.queryByRole('button', { name: 'Person view' })).toBeNull()

        fireEvent.click(await vsumButton('First'))
        fireEvent.click(await screen.findByRole('button', { name: 'Family view' }))
        await waitFor(() => expect(onError).toHaveBeenCalledTimes(2))
        expect(screen.queryByRole('button', { name: 'FamilyRegister' })).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: 'Family view' }))
        fireEvent.click(await screen.findByRole('button', { name: 'FamilyRegister' }))
        expect(onSubmit).toHaveBeenCalledWith(first, 'selector-1', ['obj-1'])
        expect(onError).toHaveBeenCalledTimes(2)
        consoleError.mockRestore()
    })

    it('creates a VSUM in the dialog with the server metamodels and selects it', async () => {
        const requests = serve()
        renderModal()
        await vsumButton('First')

        fireEvent.click(addButton())
        await screen.findByText('Create VSUM')
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Third' } })
        fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'new' } })
        fireEvent.mouseDown(screen.getByRole('combobox'))
        const options = within(screen.getByRole('listbox'))
        expect(options.getAllByRole('option').map((it) => it.textContent)).toEqual([
            'Families',
            'Persons',
        ])
        fireEvent.click(options.getByText('Persons'))
        fireEvent.click(screen.getByRole('button', { name: 'Create' }))

        await screen.findByRole('button', { name: 'New view' })
        expect(isSelected(await vsumButton('Third'))).toBe(true)
        expect(screen.queryByText('Create VSUM')).toBeNull()
        expect(requests).toEqual([
            get('/v1/metamodels'),
            get('/v1/vsums'),
            {
                method: 'POST',
                url: `${BASE_URL}/v1/vsums`,
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    metamodelName: 'Persons',
                    name: 'Third',
                    description: 'new',
                }),
            },
            get('/v1/vsums'),
            get('/v1/vsums/vsum-3/view-types'),
        ])
    })

    // PR 8.1: before, a stale cache left the VSUM column empty until the page was reloaded.
    it('lists the VSUMs after a cached view whose VSUM is gone', async () => {
        localStorage.setItem(
            'cached-view-config',
            JSON.stringify({ vsumId: 'gone', viewType: 'x', selectedObjectsEClasses: [] }),
        )
        const requests = serve()
        renderModal()

        await vsumButton('First')

        expect(localStorage.getItem('cached-view-config')).toBeNull()
        await waitFor(() =>
            expect(requests).toEqual([get('/v1/vsums'), get('/v1/metamodels'), get('/v1/vsums')]),
        )
    })

    it('closes the create dialog on cancel without a request', async () => {
        const requests = serve()
        renderModal()
        await vsumButton('First')
        await waitFor(() => expect(requests).toHaveLength(2))

        fireEvent.click(addButton())
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

        await waitFor(() => expect(screen.queryByText('Create VSUM')).toBeNull())
        expect(requests).toHaveLength(2)
        expect(screen.queryByText('View Types')).toBeNull()
    })
})
