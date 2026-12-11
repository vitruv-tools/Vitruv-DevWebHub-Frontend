import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ResolutionCommentDialog } from './ResolutionCommentDialog.tsx'

function renderDialog() {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
        <ResolutionCommentDialog
            open
            choiceLabel="Keep both"
            onConfirm={onConfirm}
            onCancel={onCancel}
        />,
    )
    return { onConfirm, onCancel }
}

// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('ResolutionCommentDialog', { timeout: 20_000 }, () => {
    it('confirms the choice with the comment as typed', () => {
        const { onConfirm } = renderDialog()

        expect(screen.getByText('Keep both')).toBeTruthy()
        fireEvent.change(screen.getByLabelText('Resolution comment (optional)'), {
            target: { value: '  both are valid  ' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))

        expect(onConfirm).toHaveBeenCalledExactlyOnceWith('  both are valid  ')
    })

    it('confirms without a comment', () => {
        const { onConfirm } = renderDialog()

        fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))

        expect(onConfirm).toHaveBeenCalledExactlyOnceWith('')
    })

    it('goes back without resolving', () => {
        const { onConfirm, onCancel } = renderDialog()

        fireEvent.click(screen.getByRole('button', { name: 'Back' }))

        expect(onCancel).toHaveBeenCalled()
        expect(onConfirm).not.toHaveBeenCalled()
    })
})
