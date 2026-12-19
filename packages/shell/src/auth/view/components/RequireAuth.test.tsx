import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthContextValue } from '../../context/useAuth.ts'
import { RequireAuth } from './RequireAuth.tsx'

const auth: Partial<AuthContextValue> = {}

vi.mock('../../context/useAuth.ts', () => ({
    useAuth: () => auth,
}))

function renderGuarded() {
    return render(
        <MemoryRouter initialEntries={['/editor?view=3#top']}>
            <RequireAuth>
                <p>Protected content</p>
            </RequireAuth>
        </MemoryRouter>,
    )
}

describe('RequireAuth', () => {
    afterEach(() => {
        for (const key of Object.keys(auth)) {
            delete auth[key as keyof AuthContextValue]
        }
    })

    it('shows a loading indicator while the session is restored', () => {
        Object.assign(auth, {
            isLoading: true,
            isAuthenticated: false,
            signIn: vi.fn(async () => undefined),
        })

        renderGuarded()

        expect(screen.getByRole('progressbar')).toBeTruthy()
        expect(screen.queryByText('Protected content')).toBeNull()
        expect(auth.signIn).not.toHaveBeenCalled()
    })

    it('starts the sign-in redirect with the current address when signed out', async () => {
        Object.assign(auth, {
            isLoading: false,
            isAuthenticated: false,
            signIn: vi.fn(async () => undefined),
        })

        renderGuarded()

        await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith('/editor?view=3#top'))
        expect(screen.getByRole('progressbar')).toBeTruthy()
        expect(screen.queryByText('Protected content')).toBeNull()
    })

    it('shows why the redirect failed and tries again on request', async () => {
        const signIn = vi
            .fn(async () => undefined)
            .mockRejectedValueOnce(new Error('Failed to fetch metadata'))
        Object.assign(auth, { isLoading: false, isAuthenticated: false, signIn })

        renderGuarded()

        expect(await screen.findByText(/Failed to fetch metadata/)).toBeTruthy()
        act(() => screen.getByRole('button', { name: 'Try again' }).click())
        expect(signIn).toHaveBeenCalledTimes(2)
    })

    it('shows its children when signed in', () => {
        Object.assign(auth, {
            isLoading: false,
            isAuthenticated: true,
            signIn: vi.fn(async () => undefined),
        })

        renderGuarded()

        expect(screen.getByText('Protected content')).toBeTruthy()
        expect(screen.queryByRole('progressbar')).toBeNull()
        expect(auth.signIn).not.toHaveBeenCalled()
    })
})
