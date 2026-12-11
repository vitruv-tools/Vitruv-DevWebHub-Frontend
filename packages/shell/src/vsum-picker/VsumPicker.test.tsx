import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApiClient } from '@vitruv-tools/devwebhub-api-client'
import type { VsumDto } from '@vitruv-tools/devwebhub-model'
import { recordRequests } from '../../../../src/test-helper/request-recorder.ts'
import { VsumPicker } from './VsumPicker.tsx'

// The client drops a trailing /api and requests /api/v1/..., so URLs are BASE_URL + /v1/....
const BASE_URL = 'http://vitruvius.test/api'
const first: VsumDto = { id: 'vsum-1', metamodelName: 'Families', name: 'First', description: '' }
const second: VsumDto = { id: 'vsum-2', metamodelName: 'Families', name: 'Second', description: '' }

function serve() {
    return recordRequests((request) => {
        const path = request.url.slice(BASE_URL.length)
        const body = path === '/v1/vsums' ? [first, second] : ['Families']
        return new Response(JSON.stringify(body))
    })
}

function renderPicker(props: { selectedVsumId?: string; allowCreate?: boolean }) {
    const onSelect = vi.fn()
    render(
        <VsumPicker
            client={createApiClient({ baseUrl: BASE_URL })}
            selectedVsumId={props.selectedVsumId}
            onSelect={onSelect}
            allowCreate={props.allowCreate}
        />,
    )
    return onSelect
}

const isSelected = (name: string) =>
    screen.getByRole('button', { name }).classList.contains('Mui-selected')

// Spec 007 FR-008: the shell's VSUM picker; OpenViewModal.test.tsx covers it inside the editor.
describe('VsumPicker', { timeout: 20_000 }, () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('marks the VSUM the caller selected and reports a click with the whole VSUM', async () => {
        serve()
        const onSelect = renderPicker({ selectedVsumId: 'vsum-2' })

        fireEvent.click(await screen.findByRole('button', { name: 'First' }))

        expect(onSelect).toHaveBeenCalledWith(first)
        expect(isSelected('Second')).toBe(true)
        expect(isSelected('First')).toBe(false)
    })

    it('without allowCreate shows no create button and loads no metamodels', async () => {
        const requests = serve()
        renderPicker({})

        await screen.findByRole('button', { name: 'First' })

        expect(screen.queryByTestId('AddIcon')).toBeNull()
        await waitFor(() => expect(requests.map((r) => r.url)).toEqual([`${BASE_URL}/v1/vsums`]))
    })

    it('with allowCreate loads the metamodels before the VSUMs', async () => {
        const requests = serve()
        renderPicker({ allowCreate: true })

        await screen.findByRole('button', { name: 'First' })

        expect(screen.getByTestId('AddIcon')).toBeTruthy()
        expect(requests.map((r) => r.url)).toEqual([
            `${BASE_URL}/v1/metamodels`,
            `${BASE_URL}/v1/vsums`,
        ])
    })
})
