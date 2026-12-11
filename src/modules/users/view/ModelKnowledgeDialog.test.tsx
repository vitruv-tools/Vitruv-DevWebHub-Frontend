import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelKnowledgeDialog } from './ModelKnowledgeDialog.tsx'

const notify = vi.fn()

vi.mock('../../../common/systems/notification/useNotify.ts', () => ({
    useNotify: () => notify,
}))

const catalog = [
    { name: 'amalthea', label: 'Amalthea' },
    { name: 'ascet', label: 'ASCET' },
    { name: 'uml', label: 'UML' },
]

type Props = ComponentProps<typeof ModelKnowledgeDialog>

function props(overrides: Partial<Props> = {}): Props {
    return {
        open: true,
        catalog,
        catalogLoading: false,
        catalogError: null,
        knownMetamodels: ['ascet'],
        onClose: vi.fn(),
        onRetry: vi.fn(),
        onSave: vi.fn().mockResolvedValue(undefined),
        ...overrides,
    }
}

function checkbox(label: string): HTMLInputElement {
    return screen.getByRole('checkbox', { name: label }) as HTMLInputElement
}

function saveButton(): HTMLButtonElement {
    return screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
}

describe('ModelKnowledgeDialog', () => {
    afterEach(() => {
        notify.mockReset()
    })

    it('lists the catalog with the known metamodels checked', () => {
        render(<ModelKnowledgeDialog {...props()} />)

        expect(checkbox('Amalthea').checked).toBe(false)
        expect(checkbox('ASCET').checked).toBe(true)
        expect(checkbox('UML').checked).toBe(false)
        expect(saveButton().disabled).toBe(false)
    })

    it('saves the toggled selection, notifies and closes', async () => {
        const p = props()
        render(<ModelKnowledgeDialog {...p} />)

        fireEvent.click(checkbox('Amalthea'))
        fireEvent.click(checkbox('ASCET'))
        fireEvent.click(saveButton())

        await waitFor(() => expect(p.onClose).toHaveBeenCalledTimes(1))
        expect(p.onSave).toHaveBeenCalledWith(['amalthea'])
        expect(notify).toHaveBeenCalledWith('Model knowledge saved', 'success')
    })

    it('shows the error of a failed save and stays open', async () => {
        const p = props({ onSave: vi.fn().mockRejectedValue(new Error('Profile is locked')) })
        render(<ModelKnowledgeDialog {...p} />)

        fireEvent.click(saveButton())

        await waitFor(() => expect(notify).toHaveBeenCalledWith('Profile is locked', 'error'))
        expect(p.onClose).not.toHaveBeenCalled()
        await waitFor(() => expect(saveButton().disabled).toBe(false))
    })

    it('disables the buttons while saving', async () => {
        let finish: () => void = () => undefined
        const p = props({ onSave: () => new Promise<void>((resolve) => (finish = resolve)) })
        render(<ModelKnowledgeDialog {...p} />)

        fireEvent.click(saveButton())

        await waitFor(() => expect(saveButton().disabled).toBe(true))
        expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(
            true,
        )
        finish()
        await waitFor(() => expect(p.onClose).toHaveBeenCalledTimes(1))
    })

    it('closes on cancel without saving', () => {
        const p = props()
        render(<ModelKnowledgeDialog {...p} />)

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

        expect(p.onClose).toHaveBeenCalledTimes(1)
        expect(p.onSave).not.toHaveBeenCalled()
    })

    it('shows a loading indicator while the catalog loads', () => {
        render(<ModelKnowledgeDialog {...props({ catalog: [], catalogLoading: true })} />)

        expect(screen.getByText('Loading metamodels…')).toBeTruthy()
        expect(saveButton().disabled).toBe(true)
    })

    it('offers a retry when the catalog failed to load', () => {
        const p = props({ catalog: [], catalogError: 'Request failed' })
        render(<ModelKnowledgeDialog {...p} />)

        expect(screen.getByText('Could not load metamodels.')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

        expect(p.onRetry).toHaveBeenCalledTimes(1)
        expect(saveButton().disabled).toBe(true)
    })

    it('says so when no metamodels are available', () => {
        render(<ModelKnowledgeDialog {...props({ catalog: [] })} />)

        expect(screen.getByText('No metamodels are available.')).toBeTruthy()
        expect(saveButton().disabled).toBe(true)
    })

    it('starts again from the known metamodels when reopened', () => {
        const p = props()
        const { rerender } = render(<ModelKnowledgeDialog {...p} />)
        fireEvent.click(checkbox('UML'))
        expect(checkbox('UML').checked).toBe(true)

        rerender(<ModelKnowledgeDialog {...p} open={false} />)
        rerender(<ModelKnowledgeDialog {...p} open />)

        expect(checkbox('UML').checked).toBe(false)
        expect(checkbox('ASCET').checked).toBe(true)
    })
})
