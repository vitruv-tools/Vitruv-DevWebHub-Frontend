import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CreateVsumModal } from './CreateVsumModal.tsx'

function renderModal() {
    const onSubmit = vi.fn()
    const onCancel = vi.fn()
    render(
        <CreateVsumModal
            open
            onSubmit={onSubmit}
            onCancel={onCancel}
            metamodels={['Families', 'Persons']}
        />,
    )
    return { onSubmit, onCancel }
}

// The first render of an MUI dialog can exceed 5 s in a parallel run.
describe('CreateVsumModal', { timeout: 20_000 }, () => {
    it('submits metamodel, name and description', () => {
        const { onSubmit } = renderModal()

        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My VSUM' } })
        fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'notes' } })
        fireEvent.mouseDown(screen.getByRole('combobox'))
        fireEvent.click(within(screen.getByRole('listbox')).getByText('Persons'))
        fireEvent.click(screen.getByRole('button', { name: 'Create' }))

        expect(onSubmit).toHaveBeenCalledWith('Persons', 'My VSUM', 'notes')
    })

    it('does not submit without a name', () => {
        const { onSubmit } = renderModal()

        fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  ' } })
        fireEvent.mouseDown(screen.getByRole('combobox'))
        fireEvent.click(within(screen.getByRole('listbox')).getByText('Persons'))
        fireEvent.click(screen.getByRole('button', { name: 'Create' }))

        expect(onSubmit).not.toHaveBeenCalled()
    })

    it('does not submit without a metamodel', () => {
        const { onSubmit } = renderModal()

        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'My VSUM' } })
        fireEvent.click(screen.getByRole('button', { name: 'Create' }))

        expect(onSubmit).not.toHaveBeenCalled()
    })

    it('cancels', () => {
        const { onCancel } = renderModal()

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

        expect(onCancel).toHaveBeenCalled()
    })
})
