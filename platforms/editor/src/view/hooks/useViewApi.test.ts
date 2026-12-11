import { VitruviusClientImpl } from '@vitruv-tools/devwebhub-api-client'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import { useViewApi } from './useViewApi.ts'

// Spec 007 T057, T090: method, URL, headers and body of each call, as they go over the wire, so that the
// switch to the generated client (PRs 6.2–6.4) can show the same requests.
const BASE = 'http://server.test/api'
const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

describe('useViewApi', () => {
    afterEach(() => vi.unstubAllGlobals())

    const client = () => new VitruviusClientImpl(BASE, vi.fn())

    it('opens a view with VSUM, selector and selected objects', async () => {
        const requests = recordRequests(() => json({ id: 'view-1', resourceSet: [] }))

        const view = await useViewApi(client()).openView('vsum-1', 'selector-1', ['/a', '/b'])

        expect(view).toEqual({ id: 'view-1', resourceSet: [] })
        expect(requests).toEqual([
            {
                method: 'POST',
                url: `${BASE}/v1/views`,
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    vsumId: 'vsum-1',
                    selectorId: 'selector-1',
                    selectedObjectIds: ['/a', '/b'],
                }),
            },
        ])
    })

    it('commits the resource set of a view', async () => {
        const requests = recordRequests()

        await useViewApi(client()).commit('view-1', [{ uri: '/x.model' }])

        expect(requests).toEqual([
            {
                method: 'PUT',
                url: `${BASE}/v1/views/view-1`,
                headers: { 'content-type': 'application/json' },
                body: '[{"uri":"/x.model"}]',
            },
        ])
    })

    it('applies the updates of a view and returns its resource set', async () => {
        const requests = recordRequests(() => json([{ uri: '/x.model' }]))

        const resourceSet = await useViewApi(client()).update('view-1')

        expect(resourceSet).toEqual([{ uri: '/x.model' }])
        expect(requests).toEqual([
            {
                method: 'POST',
                url: `${BASE}/v1/views/view-1/apply-update`,
                headers: {},
                body: undefined,
            },
        ])
    })

    it('closes a view', async () => {
        const requests = recordRequests()

        await useViewApi(client()).closeView('view-1')

        expect(requests).toEqual([
            { method: 'DELETE', url: `${BASE}/v1/views/view-1`, headers: {}, body: undefined },
        ])
    })
})
