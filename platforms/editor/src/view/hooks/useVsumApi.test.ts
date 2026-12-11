import { afterEach, describe, expect, it, vi } from 'vitest'
import { VitruviusClientImpl } from '@vitruv-tools/devwebhub-api-client'
import type { VsumDto } from '@vitruv-tools/devwebhub-model'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import { useVsumApi } from './useVsumApi.ts'

// Spec 007 T090: method, URL, headers and body of each call, as they go over the wire, so that
// the switch to the generated client (PR 6.3) can show the same requests and error texts.
const BASE = 'http://server.test/api'
const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

const serverVsums: VsumDto[] = [
    { id: 'vsum-1', metamodelName: 'Families', name: 'First', description: '' },
    { id: 'vsum-2', metamodelName: 'Persons', name: 'Second', description: 'two' },
]

describe('useVsumApi', () => {
    afterEach(() => vi.unstubAllGlobals())

    const client = (onError: (message: string) => void = vi.fn()) =>
        new VitruviusClientImpl(BASE, onError)

    it('loads the metamodel names', async () => {
        const requests = recordRequests(() => json(['Families', 'Persons']))

        expect(await useVsumApi(client()).loadMetamodels()).toEqual(['Families', 'Persons'])
        expect(requests).toEqual([
            { method: 'GET', url: `${BASE}/v1/metamodels`, headers: {}, body: undefined },
        ])
    })

    it('creates a VSUM', async () => {
        const requests = recordRequests(() => json(serverVsums[0]))

        expect(await useVsumApi(client()).createVsum('Families', 'First', '')).toEqual(
            serverVsums[0],
        )
        expect(requests).toEqual([
            {
                method: 'POST',
                url: `${BASE}/v1/vsums`,
                headers: { 'content-type': 'application/json' },
                body: '{"metamodelName":"Families","name":"First","description":""}',
            },
        ])
    })

    it('updates name and description of a VSUM', async () => {
        const requests = recordRequests(() => json(serverVsums[1]))

        expect(await useVsumApi(client()).updateVsumInfo('vsum-2', 'Second', 'two')).toEqual(
            serverVsums[1],
        )
        expect(requests).toEqual([
            {
                method: 'PUT',
                url: `${BASE}/v1/vsums/vsum-2`,
                headers: { 'content-type': 'application/json' },
                body: '{"name":"Second","description":"two"}',
            },
        ])
    })

    it('deletes a VSUM', async () => {
        const requests = recordRequests(() => new Response(null, { status: 200 }))

        await useVsumApi(client()).deleteVsum('vsum-1')

        expect(requests).toEqual([
            { method: 'DELETE', url: `${BASE}/v1/vsums/vsum-1`, headers: {}, body: undefined },
        ])
    })

    it('returns exactly the VSUMs of the server and requests only the VSUM list, not the Vitruv-Server bridge', async () => {
        const requests = recordRequests(() => json(serverVsums))

        const vsums = await useVsumApi(client()).loadVsums()

        expect(vsums).toEqual(serverVsums)
        expect(vsums.map((vsum) => vsum.name)).not.toContain('VitruvServerVsum')
        expect(requests).toEqual([
            { method: 'GET', url: `${BASE}/v1/vsums`, headers: {}, body: undefined },
        ])
    })

    it('loads the view types of a VSUM', async () => {
        const requests = recordRequests(() => json(['AllElements']))

        expect(await useVsumApi(client()).loadViewTypes('vsum-1')).toEqual(['AllElements'])
        expect(requests).toEqual([
            {
                method: 'GET',
                url: `${BASE}/v1/vsums/vsum-1/view-types`,
                headers: {},
                body: undefined,
            },
        ])
    })

    it('creates a selector for a view type', async () => {
        const selector = { id: 'selector-1', selectableObjects: [{ _id: '/' }] }
        const requests = recordRequests(() => json(selector))

        expect(await useVsumApi(client()).createSelector('vsum-1', 'AllElements')).toEqual(selector)
        expect(requests).toEqual([
            {
                method: 'POST',
                url: `${BASE}/v1/vsums/vsum-1/view-types/AllElements/selectors`,
                headers: {},
                body: undefined,
            },
        ])
    })

    it('reports the response text of a failed request and rejects with it', async () => {
        recordRequests(() => new Response('VSUM vsum-9 not found', { status: 404 }))
        const onError = vi.fn()

        await expect(useVsumApi(client(onError)).deleteVsum('vsum-9')).rejects.toThrow(
            'VSUM vsum-9 not found',
        )
        expect(onError).toHaveBeenCalledExactlyOnceWith('VSUM vsum-9 not found')
    })

    it('reports a network failure and rejects with it', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
        const onError = vi.fn()

        await expect(useVsumApi(client(onError)).loadVsums()).rejects.toThrow('Failed to fetch')
        expect(onError).toHaveBeenCalledExactlyOnceWith('Failed to fetch')
    })
})
