import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PropagationProgressOverlay } from './PropagationProgressOverlay.tsx'

describe('PropagationProgressOverlay', () => {
    it('shows a progress indicator and the default message while open', () => {
        render(<PropagationProgressOverlay open />)

        expect(screen.getByRole('progressbar')).toBeTruthy()
        expect(screen.getByText('Propagating changes…')).toBeTruthy()
    })

    it('shows the given message', () => {
        render(<PropagationProgressOverlay open message="Waiting for the server" />)

        expect(screen.getByText('Waiting for the server')).toBeTruthy()
    })

    it('renders nothing while closed', () => {
        const { container } = render(<PropagationProgressOverlay open={false} />)

        expect(container.innerHTML).toBe('')
        expect(screen.queryByRole('progressbar')).toBeNull()
    })
})
