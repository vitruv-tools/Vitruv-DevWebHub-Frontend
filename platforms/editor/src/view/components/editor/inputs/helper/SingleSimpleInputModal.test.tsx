import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SingleSimpleInputModal } from './SingleSimpleInputModal.tsx'

function renderModal() {
    const onSubmit = vi.fn(() => true)
    const close = vi.fn()
    const inputErrors = [{ message: 'Value is too long', severity: 'warn' as const }]
    render(
        <SingleSimpleInputModal
            open
            value="old"
            close={close}
            inputErrors={inputErrors}
            onSubmit={onSubmit}
        />,
    )
    return { onSubmit, close }
}

// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('SingleSimpleInputModal', { timeout: 20_000 }, () => {
    it('shows the value and the input errors', () => {
        renderModal()

        expect(screen.getByRole('textbox')).toHaveProperty('value', 'old')
        expect(screen.getByText('Value is too long')).toBeTruthy()
    })

    it('submits the edited draft and ignores input errors', () => {
        const { onSubmit } = renderModal()

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new' } })
        fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

        expect(onSubmit).toHaveBeenCalledWith('new', true)
    })

    it('closes on cancel without submitting', () => {
        const { onSubmit, close } = renderModal()

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

        expect(close).toHaveBeenCalled()
        expect(onSubmit).not.toHaveBeenCalled()
    })
})
