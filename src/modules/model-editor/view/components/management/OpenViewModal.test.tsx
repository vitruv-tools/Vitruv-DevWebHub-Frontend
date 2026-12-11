import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VitruviusClient } from '@vitruv-tools/devwebhub-api-client'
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

function mockClient() {
    const requests: { method: string; path: string; body?: unknown }[] = []
    const request = vi.fn(async (path: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        requests.push({ method, path, body: init?.body })
        return new Response(JSON.stringify(responses[`${method} ${path}`]), { status: 200 })
    })
    return { client: { request } as VitruviusClient, requests }
}

// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('OpenViewModal', { timeout: 20_000 }, () => {
    // jsdom has no Element.scrollTo; the modal scrolls to the newest column.
    beforeEach(() => {
        Element.prototype.scrollTo = vi.fn()
    })
    afterEach(() => {
        localStorage.clear()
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
        expect(requests).toEqual([
            { method: 'GET', path: '/v1/metamodels', body: undefined },
            { method: 'GET', path: '/v1/vsums', body: undefined },
            { method: 'GET', path: '/v1/vsums/vsum-1/view-types', body: undefined },
            {
                method: 'POST',
                path: '/v1/vsums/vsum-1/view-types/Family view/selectors',
                body: undefined,
            },
        ])
        expect(JSON.parse(localStorage.getItem('cached-view-config')!)).toEqual({
            vsumId: 'vsum-1',
            viewType: 'Family view',
            selectedObjectsEClasses: ['FamilyRegister'],
        })
    })
})
