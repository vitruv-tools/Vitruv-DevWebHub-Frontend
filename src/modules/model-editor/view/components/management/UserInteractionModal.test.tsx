import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { UserInteractionPayload } from '../../../types/api-propagation-task.ts'
import { buildInteractionResponse } from '../../../helpers/build-interaction-response.ts'
import { UserInteractionModal } from './UserInteractionModal.tsx'

const PREFIX = 'http://vitruv.tools/change/interaction#//'

function interaction(type: string, extra: Partial<UserInteractionPayload> = {}) {
    return { eClass: PREFIX + type, message: 'Question?', ...extra }
}

function renderModal(payload: UserInteractionPayload | undefined, onDismiss?: () => void) {
    const onSubmit = vi.fn()
    render(
        <UserInteractionModal
            open
            interaction={payload}
            onSubmit={onSubmit}
            onDismiss={onDismiss}
        />,
    )
    return onSubmit
}

describe('UserInteractionModal', () => {
    it('renders nothing without an interaction', () => {
        renderModal(undefined)
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('shows the message of the interaction', () => {
        renderModal(interaction('NotificationUserInteraction'))
        expect(screen.getByText('Question?')).toBeTruthy()
    })

    it.each([
        [true, 'Yes'],
        [false, 'No'],
    ])('answers a confirmation with %s', (confirmed, button) => {
        const payload = interaction('ConfirmationUserInteraction')
        const onSubmit = renderModal(payload)

        fireEvent.click(screen.getByRole('button', { name: button }))

        expect(onSubmit).toHaveBeenCalledWith(buildInteractionResponse(payload, confirmed))
    })

    it('acknowledges a notification', () => {
        const payload = interaction('NotificationUserInteraction')
        const onSubmit = renderModal(payload)

        fireEvent.click(screen.getByRole('button', { name: 'OK' }))

        expect(onSubmit).toHaveBeenCalledWith(buildInteractionResponse(payload, true))
    })

    it('submits free text and shows the validation error of the server', () => {
        const payload = interaction('FreeTextUserInteraction', { validationError: 'Too short' })
        const onSubmit = renderModal(payload)
        expect(screen.getByText('Too short')).toBeTruthy()

        fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'abc' } })
        fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

        expect(onSubmit).toHaveBeenCalledWith(buildInteractionResponse(payload, 'abc'))
    })

    it('renders the choices of a single selection and submits the chosen index', () => {
        const payload = interaction('MultipleChoiceSingleSelectionUserInteraction', {
            choices: ['first', 'second'],
        })
        const onSubmit = renderModal(payload)

        fireEvent.click(screen.getByRole('radio', { name: 'second' }))
        fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

        expect(onSubmit).toHaveBeenCalledWith(buildInteractionResponse(payload, 1))
    })

    it('renders the choices of a multi selection and submits the sorted indices', () => {
        const payload = interaction('MultipleChoiceMultiSelectionUserInteraction', {
            choices: ['a', 'b', 'c'],
        })
        const onSubmit = renderModal(payload)

        fireEvent.click(screen.getByRole('checkbox', { name: '2: c' }))
        fireEvent.click(screen.getByRole('checkbox', { name: '0: a' }))
        fireEvent.click(screen.getByRole('checkbox', { name: '1: b' }))
        fireEvent.click(screen.getByRole('checkbox', { name: '1: b' }))
        fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

        expect(onSubmit).toHaveBeenCalledWith(buildInteractionResponse(payload, [0, 2]))
    })

    it('offers closing only with a dismiss callback', () => {
        const onDismiss = vi.fn()
        renderModal(interaction('NotificationUserInteraction'), onDismiss)

        fireEvent.click(screen.getByRole('button', { name: 'Close dialog and view' }))

        expect(onDismiss).toHaveBeenCalledOnce()
    })

    it('has no close button without a dismiss callback', () => {
        renderModal(interaction('NotificationUserInteraction'))
        expect(screen.queryByRole('button', { name: 'Close dialog and view' })).toBeNull()
    })

    it('clears the typed text when the server asks again with a new validation error', () => {
        const first = interaction('FreeTextUserInteraction', { validationError: 'Too short' })
        const { rerender } = render(
            <UserInteractionModal open interaction={first} onSubmit={vi.fn()} />,
        )
        fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'abc' } })

        const second = interaction('FreeTextUserInteraction', {
            validationError: 'Still too short',
        })
        rerender(<UserInteractionModal open interaction={second} onSubmit={vi.fn()} />)

        expect(screen.getByText('Still too short')).toBeTruthy()
        expect(screen.getByLabelText('Your answer')).toHaveProperty('value', '')
    })

    it('shows a default message when the interaction has none', () => {
        renderModal(interaction('NotificationUserInteraction', { message: undefined }))
        expect(screen.getByText('Please respond to continue propagation.')).toBeTruthy()
    })

    it('offers no answer for an unknown interaction kind', () => {
        renderModal(interaction('UnknownUserInteraction'), vi.fn())

        expect(screen.getByText('Question?')).toBeTruthy()
        expect(
            screen.getAllByRole('button').map((button) => button.getAttribute('aria-label')),
        ).toEqual(['Close dialog and view'])
    })
})
