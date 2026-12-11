import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEditorApiClient } from '../../../infra/editor-api-client.ts'
import { recordRequests } from '../../../../../../src/test-helper/request-recorder.ts'
import { OpenViewModal } from './OpenViewModal.tsx'

const responses: Record<string, unknown> = {
    'GET /v1/metamodels': ['Families'],
    'GET /v1/vsums': [{ id: 'vsum-1', metamodelName: 'Families', name: 'First', description: '' }],
    'GET /v1/vsums/vsum-1/view-types': ['Family view'],
    'POST /v1/vsums/vsum-1/view-types/Family view/selectors': {
        id: 'selector-1',
        selectableObjects: [{ _id: 'obj-1', eClass: 'FamilyRegister' }],
    },
}

const BASE = 'http://server.test/api'

/** A client whose requests are answered from `responses` and recorded at fetch. */
function mockClient() {
    const requests = recordRequests(({ method, url }) => {
        const path = decodeURIComponent(url.slice(BASE.length))
        return new Response(JSON.stringify(responses[`${method} ${path}`]), { status: 200 })
    })
    return { client: createEditorApiClient(BASE, vi.fn()), requests }
}

// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('OpenViewModal', { timeout: 20_000 }, () => {
    // jsdom has no Element.scrollTo; the modal scrolls to the newest column.
    beforeEach(() => {
        Element.prototype.scrollTo = vi.fn()
    })
    afterEach(() => {
        localStorage.clear()
        vi.unstubAllGlobals()
        delete (Element.prototype as Partial<Element>).scrollTo
    })

    it('walks from the VSUM list over view types and objects to opening the view', async () => {
        const { client, requests } = mockClient()
        const onSubmit = vi.fn()
        render(<OpenViewModal open onSubmit={onSubmit} client={client} />)

        fireEvent.click(await screen.findByRole('button', { name: 'First' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Family view' }))
        fireEvent.click(await screen.findByRole('button', { name: 'FamilyRegister' }))

        expect(onSubmit).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'vsum-1' }),
            'selector-1',
            ['obj-1'],
        )
        const request = (method: string, path: string) => ({
            method,
            url: BASE + path,
            headers: {},
            body: undefined,
        })
        expect(requests).toEqual([
            request('GET', '/v1/metamodels'),
            request('GET', '/v1/vsums'),
            request('GET', '/v1/vsums/vsum-1/view-types'),
            request('POST', '/v1/vsums/vsum-1/view-types/Family%20view/selectors'),
        ])
        expect(JSON.parse(localStorage.getItem('cached-view-config')!)).toEqual({
            vsumId: 'vsum-1',
            viewType: 'Family view',
            selectedObjectsEClasses: ['FamilyRegister'],
        })
    })
})
