import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEditorApiClient } from '../../../infra/editor-api-client.ts'
import type { Vsum } from '@vitruv-tools/devwebhub-model'
import { ConfirmDialogProvider } from '@vitruv-tools/devwebhub-shell'
import { recordRequests } from '../../../../../../src/test-helper/request-recorder.ts'
import { UpdateVsumModal } from './UpdateVsumModal.tsx'

const BASE = 'http://server.test/api'

const vsum: Vsum = {
    id: 'vsum-1',
    metamodelName: 'Families',
    name: 'First',
    description: 'old',
    ecoreModels: [],
}

function renderModal() {
    const requests = recordRequests(async (request) =>
        request.method === 'PUT'
            ? new Response(JSON.stringify({ ...vsum, ...(await request.json()) }))
            : new Response(null, { status: 204 }),
    )
    const callbacks = { close: vi.fn(), afterSave: vi.fn(), afterDelete: vi.fn() }
    render(
        <ConfirmDialogProvider>
            <UpdateVsumModal
                open
                vsum={vsum}
                client={createEditorApiClient(BASE, vi.fn())}
                {...callbacks}
            />
        </ConfirmDialogProvider>,
    )
    return { requests, ...callbacks }
}

// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('UpdateVsumModal', { timeout: 20_000 }, () => {
    afterEach(() => vi.unstubAllGlobals())

    it('saves the trimmed name and the description', async () => {
        const { requests, afterSave, close } = renderModal()

        fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Renamed ' } })
        fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'new' } })
        fireEvent.click(screen.getByRole('button', { name: 'Update' }))

        await waitFor(() => expect(close).toHaveBeenCalled())
        expect(requests).toEqual([
            {
                method: 'PUT',
                url: `${BASE}/v1/vsums/vsum-1`,
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: 'Renamed', description: 'new' }),
            },
        ])
        expect(afterSave).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Renamed', description: 'new' }),
        )
    })

    it('deletes the VSUM after confirmation', async () => {
        const { requests, afterDelete, close } = renderModal()

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
        const dialog = await screen.findByRole('dialog', { name: 'Delete VSUM' })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

        await waitFor(() => expect(close).toHaveBeenCalled())
        expect(requests).toEqual([
            { method: 'DELETE', url: `${BASE}/v1/vsums/vsum-1`, headers: {}, body: undefined },
        ])
        expect(afterDelete).toHaveBeenCalled()
    })
})
