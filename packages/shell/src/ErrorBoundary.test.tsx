import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary.tsx'

function Broken(): never {
    throw new Error('Model graph is missing')
}

// jsdom cannot reload, so window.location is replaced while a test runs.
const originalLocation = Object.getOwnPropertyDescriptor(window, 'location')!
const reload = vi.fn()

describe('ErrorBoundary', () => {
    beforeEach(() => {
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: { ...window.location, reload },
        })
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
    })

    afterEach(() => {
        Object.defineProperty(window, 'location', originalLocation)
        vi.restoreAllMocks()
        reload.mockReset()
        localStorage.clear()
    })

    it('renders its children while they render without error', () => {
        render(
            <ErrorBoundary>
                <p>Editor</p>
            </ErrorBoundary>,
        )

        expect(screen.getByText('Editor')).toBeTruthy()
        expect(screen.queryByText('Something went wrong')).toBeNull()
    })

    it('shows the fallback with the error message when a child throws', () => {
        render(
            <ErrorBoundary>
                <Broken />
            </ErrorBoundary>,
        )

        expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy()
        expect(screen.getByText('Model graph is missing')).toBeTruthy()
        expect(console.error).toHaveBeenCalledWith(
            'Uncaught error:',
            expect.objectContaining({ message: 'Model graph is missing' }),
            expect.anything(),
        )
    })

    it('reloads and keeps the browser storage on "Just reload"', () => {
        localStorage.setItem('cached-view-config', '{}')
        render(
            <ErrorBoundary>
                <Broken />
            </ErrorBoundary>,
        )

        fireEvent.click(screen.getByRole('button', { name: 'Just reload' }))

        expect(reload).toHaveBeenCalledTimes(1)
        expect(localStorage.getItem('cached-view-config')).toBe('{}')
    })

    it('clears the browser storage and reloads on "Clear caches and reload"', () => {
        localStorage.setItem('cached-view-config', '{}')
        localStorage.setItem('profile.token.ada', 'secret')
        render(
            <ErrorBoundary>
                <Broken />
            </ErrorBoundary>,
        )

        fireEvent.click(screen.getByRole('button', { name: 'Clear caches and reload' }))

        expect(localStorage).toHaveLength(0)
        expect(reload).toHaveBeenCalledTimes(1)
    })
})
