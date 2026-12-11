import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialogProvider } from './ConfirmDialogProvider.tsx'
import { type ConfirmDialogContextValue, useConfirmDialog } from './useConfirmDialog.ts'

function renderProvider() {
    const latest: { current?: ConfirmDialogContextValue } = {}
    function Probe() {
        latest.current = useConfirmDialog()
        return <p>Page</p>
    }
    render(
        <ConfirmDialogProvider>
            <Probe />
        </ConfirmDialogProvider>,
    )
    return latest
}

function open(latest: { current?: ConfirmDialogContextValue }, onCancel?: () => void) {
    const onConfirm = vi.fn()
    act(() =>
        latest.current!.openConfirmDialog({
            title: 'Delete view?',
            text: 'The view cannot be restored.',
            confirmLabel: 'Delete',
            onConfirm,
            onCancel,
        }),
    )
    return onConfirm
}

async function expectClosed() {
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

describe('ConfirmDialogProvider', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('renders its children and no dialog until one is opened', () => {
        renderProvider()

        expect(screen.getByText('Page')).toBeTruthy()
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('shows the title, the text and the confirm label', () => {
        const latest = renderProvider()

        open(latest)

        const dialog = screen.getByRole('dialog')
        expect(dialog.textContent).toContain('Delete view?')
        expect(dialog.textContent).toContain('The view cannot be restored.')
        expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
    })

    it('calls onConfirm and closes on confirm', async () => {
        const latest = renderProvider()
        const onCancel = vi.fn()
        const onConfirm = open(latest, onCancel)

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

        expect(onConfirm).toHaveBeenCalledTimes(1)
        expect(onCancel).not.toHaveBeenCalled()
        await expectClosed()
    })

    it('calls onCancel and closes on cancel', async () => {
        const latest = renderProvider()
        const onCancel = vi.fn()
        const onConfirm = open(latest, onCancel)

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

        expect(onCancel).toHaveBeenCalledTimes(1)
        expect(onConfirm).not.toHaveBeenCalled()
        await expectClosed()
    })

    it('calls onCancel and closes on Escape', async () => {
        const latest = renderProvider()
        const onCancel = vi.fn()
        const onConfirm = open(latest, onCancel)

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

        expect(onCancel).toHaveBeenCalledTimes(1)
        expect(onConfirm).not.toHaveBeenCalled()
        await expectClosed()
    })

    it('closes on Escape without onCancel', async () => {
        const latest = renderProvider()
        const onConfirm = open(latest)

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

        expect(onConfirm).not.toHaveBeenCalled()
        await expectClosed()
    })

    it('closes from closeConfirmDialog without calling a callback', async () => {
        const latest = renderProvider()
        const onCancel = vi.fn()
        const onConfirm = open(latest, onCancel)

        act(() => latest.current!.closeConfirmDialog())

        expect(onConfirm).not.toHaveBeenCalled()
        expect(onCancel).not.toHaveBeenCalled()
        await expectClosed()
    })

    it('useConfirmDialog fails outside the provider', () => {
        function Orphan() {
            useConfirmDialog()
            return null
        }
        vi.spyOn(console, 'error').mockImplementation(() => undefined)

        expect(() => render(<Orphan />)).toThrow(
            'useConfirmDialog must be used within a ConfirmDialogProvider',
        )
    })
})
