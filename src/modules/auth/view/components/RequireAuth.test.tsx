import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthContextValue } from '../../context/useAuth.ts'
import { RequireAuth } from './RequireAuth.tsx'

const auth: Partial<AuthContextValue> = {}

vi.mock('../../context/useAuth.ts', () => ({
    useAuth: () => auth,
}))

function renderGuarded() {
    return render(
        <RequireAuth>
            <p>Protected content</p>
        </RequireAuth>,
    )
}

describe('RequireAuth', () => {
    afterEach(() => {
        for (const key of Object.keys(auth)) {
            delete auth[key as keyof AuthContextValue]
        }
    })

    it('shows a loading indicator while the session is restored', () => {
        Object.assign(auth, { isLoading: true, isAuthenticated: false })

        renderGuarded()

        expect(screen.getByRole('progressbar')).toBeTruthy()
        expect(screen.queryByText('Protected content')).toBeNull()
        expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull()
    })

    it('shows the sign-in page when signed out', () => {
        Object.assign(auth, { isLoading: false, isAuthenticated: false })

        renderGuarded()

        expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
        expect(screen.queryByText('Protected content')).toBeNull()
    })

    it('shows its children when signed in', () => {
        Object.assign(auth, { isLoading: false, isAuthenticated: true })

        renderGuarded()

        expect(screen.getByText('Protected content')).toBeTruthy()
        expect(screen.queryByRole('progressbar')).toBeNull()
        expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull()
    })
})
