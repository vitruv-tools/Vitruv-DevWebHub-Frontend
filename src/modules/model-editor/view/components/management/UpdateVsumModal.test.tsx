import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { VitruviusClient } from '@vitruv-tools/devwebhub-api-client'
import type { Vsum } from '@vitruv-tools/devwebhub-model'
import { ConfirmDialogProvider } from '@vitruv-tools/devwebhub-shell'
import { UpdateVsumModal } from './UpdateVsumModal.tsx'

const vsum: Vsum = {
    id: 'vsum-1',
    metamodelName: 'Families',
    name: 'First',
    description: 'old',
    ecoreModels: [],
}

function renderModal() {
    const request = vi.fn(async (_path: string, init?: RequestInit) =>
        init?.method === 'PUT'
            ? new Response(JSON.stringify({ ...vsum, ...JSON.parse(String(init.body)) }))
            : new Response(null, { status: 204 }),
    )
    const callbacks = { close: vi.fn(), afterSave: vi.fn(), afterDelete: vi.fn() }
    render(
        <ConfirmDialogProvider>
            <UpdateVsumModal
                open
                vsum={vsum}
                client={{ request } as VitruviusClient}
                {...callbacks}
            />
        </ConfirmDialogProvider>,
    )
    return { request, ...callbacks }
}

// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('UpdateVsumModal', { timeout: 20_000 }, () => {
    it('saves the trimmed name and the description', async () => {
        const { request, afterSave, close } = renderModal()

        fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Renamed ' } })
        fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'new' } })
        fireEvent.click(screen.getByRole('button', { name: 'Update' }))

        await waitFor(() => expect(close).toHaveBeenCalled())
        expect(request).toHaveBeenCalledWith('/v1/vsums/vsum-1', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Renamed', description: 'new' }),
        })
        expect(afterSave).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Renamed', description: 'new' }),
        )
    })

    it('deletes the VSUM after confirmation', async () => {
        const { request, afterDelete, close } = renderModal()

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
        const dialog = await screen.findByRole('dialog', { name: 'Delete VSUM' })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

        await waitFor(() => expect(close).toHaveBeenCalled())
        expect(request).toHaveBeenCalledWith('/v1/vsums/vsum-1', { method: 'DELETE' })
        expect(afterDelete).toHaveBeenCalled()
    })
})
