import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { VITRUVIUS_SERVER_BASE_URL } from '@vitruv-tools/devwebhub-shell'
import { recordRequests } from '../../../../../../src/test-helper/request-recorder.ts'
import { testHelperApiEcoreModel } from '../../../../../../src/test-helper/test-model/ecore-model/api-ecore-model.ts'
import { testHelperApiResources } from '../../../../../../src/test-helper/test-model/vsum/api-resources.ts'
import { ModelManagerPage } from './ModelManagerPage.tsx'

const notify = vi.hoisted(() => vi.fn())

vi.mock('@vitruv-tools/devwebhub-shell', async () => ({
    ...(await vi.importActual<typeof import('@vitruv-tools/devwebhub-shell')>(
        '@vitruv-tools/devwebhub-shell',
    )),
    ALLOW_MULTIPLE_SELECTED_OBJECTS: true,
    useNotify: () => notify,
    useAuth: () => ({ user: { username: 'ada', name: 'Ada' }, signOut: vi.fn() }),
    useModelKnowledge: () => ({ openSettings: vi.fn() }),
    useConfirmDialog: () => ({ openConfirmDialog: vi.fn() }),
}))
vi.mock('@vitruv-tools/devwebhub-visualization', async () => ({
    ...(await vi.importActual<typeof import('@vitruv-tools/devwebhub-visualization')>(
        '@vitruv-tools/devwebhub-visualization',
    )),
    ModelGraphView: () => <div>diagram</div>,
}))

const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

const SERVER: Record<string, unknown> = {
    'GET /v1/metamodels': ['Tests'],
    'GET /v1/vsums': [{ id: 'vsum-1', metamodelName: 'Tests', name: 'Test VSUM', description: '' }],
    'GET /v1/vsums/vsum-1/view-types': ['AllElements'],
    'POST /v1/vsums/vsum-1/view-types/AllElements/selectors': {
        id: 'selector-1',
        selectableObjects: [{ _id: '/', eClass: 'TestAll' }],
    },
    'GET /v1/metamodels/Tests/ecore-models': [testHelperApiEcoreModel],
    'POST /v1/views': { id: 'view-1', resourceSet: [testHelperApiResources] },
    'POST /v1/views/view-1/apply-update/async': { taskId: 'task-1' },
    'GET /v1/tasks/task-1': {
        state: 'COMPLETED',
        result: JSON.stringify([testHelperApiResources]),
    },
}

function serve(failures: Record<string, Response> = {}) {
    return recordRequests((request) => {
        const key = `${request.method} ${request.url.slice(VITRUVIUS_SERVER_BASE_URL.length)}`
        if (key in failures) return failures[key].clone()
        if (!(key in SERVER)) throw new Error(`unexpected request ${key}`)
        return json(SERVER[key])
    })
}

const row = (name: string) => screen.getByText(name).closest('tr')!

/** Opens the view through the dialog and selects the second element of the given class. */
async function openView(elementClass: string) {
    const requests = serve()
    render(<ModelManagerPage />)
    fireEvent.click(await screen.findByText('Test VSUM'))
    fireEvent.click(await screen.findByText('AllElements'))
    fireEvent.click(await screen.findByText('TestAll'))
    fireEvent.click(screen.getByRole('button', { name: 'Open View' }))
    fireEvent.click(await screen.findByText('TestAll'))
    fireEvent.click(screen.getAllByText(elementClass)[1])
    return requests
}

// Spec 007 T115 (decision 66): the editor page with its grid, editor, inputs and view logic.
// The whole flow renders the page many times; under a parallel run it can exceed 5 s.
describe('ModelManagerPage', { timeout: 20_000 }, () => {
    beforeEach(() => {
        localStorage.clear()
        notify.mockClear()
        Element.prototype.scrollTo = () => {} // not in jsdom; OpenViewModal scrolls its columns
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe() {}
                disconnect() {}
            },
        )
    })
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        delete (Element.prototype as Partial<Element>).scrollTo
    })

    it('opens a view, edits a single and an array property and updates the view', async () => {
        const requests = await openView('TestAttributes')
        // T056: the selected element is remembered under this key.
        expect(JSON.parse(localStorage.getItem('selectedResourceId')!)).toBe(
            '.0///@testAttributes.1',
        )

        const singleInput = () => within(row('testString0To1')).getByRole('textbox')
        const update = () => screen.getByRole('button', { name: 'Update' })
        expect(update()).toHaveProperty('disabled', true)
        fireEvent.change(singleInput(), { target: { value: 'Changed' } })
        const arrayInput = within(row('testString0To3')).getByRole('combobox')
        fireEvent.change(arrayInput, { target: { value: 'Hello 3' } })
        fireEvent.keyDown(arrayInput, { key: 'Enter' })
        expect(within(row('testString0To3')).getByText('Hello 3')).toBeTruthy()
        fireEvent.click(update())

        // The server's resource set replaces the edited one.
        await waitFor(() => expect(singleInput()).toHaveProperty('value', 'Hello'))
        expect(update()).toHaveProperty('disabled', true)
        expect(
            requests.map((r) => `${r.method} ${r.url.slice(VITRUVIUS_SERVER_BASE_URL.length)}`),
        ).toEqual([
            'GET /v1/metamodels',
            'GET /v1/vsums',
            'GET /v1/vsums/vsum-1/view-types',
            'POST /v1/vsums/vsum-1/view-types/AllElements/selectors',
            'GET /v1/metamodels/Tests/ecore-models',
            'POST /v1/views',
            'POST /v1/views/view-1/apply-update/async',
            'GET /v1/tasks/task-1',
        ])
        // T090: handleOpenView loads the Ecore models of the VSUM's metamodel.
        expect(requests[4]).toEqual({
            method: 'GET',
            url: `${VITRUVIUS_SERVER_BASE_URL}/v1/metamodels/Tests/ecore-models`,
            headers: {},
            body: undefined,
        })
        expect(JSON.parse(requests[5].body!)).toEqual({
            vsumId: 'vsum-1',
            selectorId: 'selector-1',
            selectedObjectIds: ['/'],
        })
        const committed = requests[6].body!
        expect(committed).toContain('"testString0To1":"Changed"')
        expect(committed).toContain('"testString0To3":["Hello 1","Hello 2","Hello 3"]')
    })

    it('edits a single reference with the instances of its type', async () => {
        await openView('TestSimpleReferences')
        const reference = () => within(row('testSimpleReference0To1')).getByRole('combobox')
        expect(reference()).toHaveProperty('value', 'Hello 1 : SomeHelper01')

        fireEvent.keyDown(reference(), { key: 'ArrowDown' })
        fireEvent.click(screen.getByRole('option', { name: 'Hello 2 : SomeHelper01' }))

        expect(reference()).toHaveProperty('value', 'Hello 2 : SomeHelper01')
        expect(screen.getByRole('button', { name: 'Update' })).toHaveProperty('disabled', false)
    })

    it('shows the response text of a failed request as an error', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        serve({ 'GET /v1/metamodels': new Response('Server busy', { status: 503 }) })

        render(<ModelManagerPage />)

        await waitFor(() => expect(notify).toHaveBeenCalledWith('Server busy', 'error'))
    })
})
