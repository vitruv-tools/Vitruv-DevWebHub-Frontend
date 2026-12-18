import { act, render, screen, waitFor } from '@testing-library/react'
import type { User, UserManager } from 'oidc-client-ts'
import { StrictMode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeUserManager, fakeUser } from '../../../../../src/test-helper/fake-user-manager.ts'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import { AuthCallback } from '../view/components/AuthCallback.tsx'
import { RequireAuth } from '../view/components/RequireAuth.tsx'
import { AuthProvider } from './AuthContext.tsx'
import { type AuthContextValue, useAuth } from './useAuth.ts'

let manager: FakeUserManager

function Probe({ report }: Readonly<{ report: (auth: AuthContextValue) => void }>) {
    report(useAuth())
    return null
}

async function renderProvider() {
    const authRef: { current?: AuthContextValue } = {}
    render(
        <AuthProvider userManager={manager as unknown as UserManager}>
            <Probe report={(auth) => (authRef.current = auth)} />
        </AuthProvider>,
    )
    await waitFor(() => expect(authRef.current!.isLoading).toBe(false))
    return authRef
}

function Address() {
    const { pathname, search } = useLocation()
    const { signOut } = useAuth()
    return (
        <>
            <p>At {pathname + search}</p>
            <button onClick={() => void signOut()}>Sign out</button>
        </>
    )
}

/** The shell's routes in small, in strict mode as in the app: callback route, one guarded page. */
function renderRoutes(address: string) {
    render(
        <StrictMode>
            <AuthProvider userManager={manager as unknown as UserManager}>
                <MemoryRouter initialEntries={[address]}>
                    <Routes>
                        <Route path="/auth/callback" element={<AuthCallback />} />
                        <Route
                            path="*"
                            element={
                                <RequireAuth>
                                    <Address />
                                </RequireAuth>
                            }
                        />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </StrictMode>,
    )
}

/** Keycloak's token endpoint answers after a moment, then the library raises userLoaded. */
function answerCallback(user: User) {
    manager.signinRedirectCallback.mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
        manager.load(user)
        return user
    })
}

describe('AuthProvider (OpenID Connect, research R14)', () => {
    beforeEach(() => {
        localStorage.clear()
        manager = new FakeUserManager()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        localStorage.clear()
    })

    it('stays signed out without a stored user and sends no request', async () => {
        const requests = recordRequests()

        const auth = await renderProvider()

        expect(auth.current!.user).toBeNull()
        expect(auth.current!.isAuthenticated).toBe(false)
        expect(auth.current!.getAccessToken()).toBeUndefined()
        expect(manager.signinRedirect).not.toHaveBeenCalled()
        expect(requests).toEqual([])
    })

    it('restores the stored user from the ID-token claims, the username being the e-mail local part', async () => {
        manager.stored = fakeUser()

        const auth = await renderProvider()

        expect(auth.current!.user).toEqual({
            id: 'sub-ada',
            username: 'ada',
            email: 'ada@example.org',
            name: 'Ada Lovelace',
            givenName: 'Ada',
            familyName: 'Lovelace',
            emailVerified: false,
            scope: 'openid profile email',
        })
        expect(auth.current!.isAuthenticated).toBe(true)
        expect(auth.current!.getAccessToken()).toBe('access-1')
    })

    it('falls back to preferred_username and the given and family name', async () => {
        manager.stored = fakeUser({ email: undefined, name: undefined, email_verified: true })

        const auth = await renderProvider()

        expect(auth.current!.user).toMatchObject({
            username: 'ada.lovelace',
            name: 'Ada Lovelace',
            emailVerified: true,
        })
    })

    it('renews an expired stored user with its refresh token', async () => {
        manager.stored = fakeUser({}, { expired: true })
        manager.signinSilent.mockResolvedValue(fakeUser({}, { accessToken: 'access-2' }))

        const auth = await renderProvider()

        expect(manager.signinSilent).toHaveBeenCalledOnce()
        expect(auth.current!.isAuthenticated).toBe(true)
        expect(auth.current!.getAccessToken()).toBe('access-2')
    })

    it('renews once when the token expires while the stored user is being renewed', async () => {
        manager.stored = fakeUser({}, { expired: true })
        manager.signinSilent.mockImplementation(async () => {
            manager.raise('expired')
            return fakeUser({}, { accessToken: 'access-2' })
        })

        await renderProvider()

        expect(manager.signinSilent).toHaveBeenCalledOnce()
    })

    it('keeps the user when Keycloak cannot be reached and renews once the browser is online', async () => {
        manager.stored = fakeUser({}, { expired: true })
        manager.signinSilent.mockRejectedValueOnce(new TypeError('Failed to fetch'))
        const auth = await renderProvider()

        expect(manager.removeUser).not.toHaveBeenCalled()
        expect(auth.current!.isAuthenticated).toBe(true)

        manager.signinSilent.mockResolvedValueOnce(fakeUser({}, { accessToken: 'access-2' }))
        await act(async () => globalThis.dispatchEvent(new Event('online')))

        await waitFor(() => expect(auth.current!.getAccessToken()).toBe('access-2'))
        expect(manager.signinSilent).toHaveBeenCalledTimes(2)
    })

    it('removes what the old sign-in stored, also browser accounts with passwords, and keeps the profile tokens', async () => {
        localStorage.setItem('auth.access_token', 'old')
        localStorage.setItem('auth.user', '{}')
        localStorage.setItem('auth.local-users', '[{"password":"secret"}]')
        localStorage.setItem('profile.token.ada', 'profile-secret')
        localStorage.setItem('selectedResourceId', 'r1')

        await renderProvider()

        expect(Object.keys(localStorage).sort()).toEqual([
            'profile.token.ada',
            'selectedResourceId',
        ])
    })

    it('drops an expired stored user whose renewal fails', async () => {
        manager.stored = fakeUser({}, { expired: true })

        const auth = await renderProvider()

        expect(manager.removeUser).toHaveBeenCalledOnce()
        expect(auth.current!.user).toBeNull()
        expect(auth.current!.isAuthenticated).toBe(false)
    })

    it('takes the renewed token of a userLoaded event', async () => {
        manager.stored = fakeUser()
        const auth = await renderProvider()

        act(() => manager.load(fakeUser({}, { accessToken: 'access-2' })))

        expect(auth.current!.getAccessToken()).toBe('access-2')
    })

    it('signs out locally when the access token expires and cannot be renewed', async () => {
        manager.stored = fakeUser()
        const auth = await renderProvider()

        await act(async () => manager.raise('expired'))

        expect(manager.signinSilent).toHaveBeenCalledOnce()
        await waitFor(() => expect(auth.current!.isAuthenticated).toBe(false))
        expect(auth.current!.user).toBeNull()
    })

    it('signs in by a redirect to Keycloak with the address as state', async () => {
        const auth = await renderProvider()

        await act(() => auth.current!.signIn('/hub/items/7'))

        expect(manager.signinRedirect).toHaveBeenCalledWith({ state: '/hub/items/7' })
    })

    it('signs out by a redirect to Keycloak and keeps the profile tokens', async () => {
        manager.stored = fakeUser()
        localStorage.setItem('profile.token.ada', 'profile-secret')
        const auth = await renderProvider()

        act(() => void auth.current!.signOut())

        expect(manager.signoutRedirect).toHaveBeenCalledOnce()
        expect(localStorage.getItem('profile.token.ada')).toBe('profile-secret')
    })

    it('stays loading while it leaves for Keycloak, so no page starts a new sign-in', async () => {
        manager.stored = fakeUser()
        renderRoutes('/editor')
        await screen.findByText('At /editor')
        const signOut = screen.getByRole('button', { name: 'Sign out' })

        act(() => signOut.click())

        await waitFor(() => expect(manager.removeUser).toHaveBeenCalledOnce())
        expect(screen.getByRole('progressbar')).toBeTruthy()
        expect(manager.signinRedirect).not.toHaveBeenCalled()
    })

    it('signs in again when the sign-out redirect fails', async () => {
        manager.stored = fakeUser()
        manager.signoutRedirect.mockImplementationOnce(async () => {
            await manager.removeUser()
            throw new Error('Failed to fetch')
        })
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const auth = await renderProvider()

        await act(() => auth.current!.signOut())

        expect(console.error).toHaveBeenCalledWith(
            'Sign-out at Keycloak failed:',
            expect.any(Error),
        )
        expect(auth.current!.isLoading).toBe(false)
        expect(auth.current!.isAuthenticated).toBe(false)
    })

    it('starts a new sign-in on the page when the sign-out redirect fails', async () => {
        manager.stored = fakeUser()
        manager.signoutRedirect.mockImplementationOnce(async () => {
            await manager.removeUser()
            throw new Error('Failed to fetch')
        })
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        renderRoutes('/editor')
        await screen.findByText('At /editor')

        act(() => screen.getByRole('button', { name: 'Sign out' }).click())

        await waitFor(() =>
            expect(manager.signinRedirect).toHaveBeenCalledWith({ state: '/editor' }),
        )
    })

    it('useAuth fails outside the provider', () => {
        function Orphan() {
            useAuth()
            return null
        }
        vi.spyOn(console, 'error').mockImplementation(() => undefined)

        expect(() => render(<Orphan />)).toThrow('useAuth must be used within an AuthProvider')
    })
})

describe('sign-in redirect and callback (joint 001 FR-026)', () => {
    beforeEach(() => {
        manager = new FakeUserManager()
    })

    it('starts the redirect with the requested address when a signed-out user opens a page', async () => {
        renderRoutes('/hub/items/7?tab=comments#c3')

        await waitFor(() =>
            expect(manager.signinRedirect).toHaveBeenCalledWith({
                state: '/hub/items/7?tab=comments#c3',
            }),
        )
        expect(manager.signinRedirect).toHaveBeenCalledOnce()
        expect(screen.getByRole('progressbar')).toBeTruthy()
        expect(screen.queryByText(/^At /)).toBeNull()
    })

    it('completes the sign-in at the callback and continues to the requested address', async () => {
        answerCallback(fakeUser({}, { state: '/hub/items/7?tab=comments' }))

        renderRoutes('/auth/callback?code=abc&state=xyz')

        expect(await screen.findByText('At /hub/items/7?tab=comments')).toBeTruthy()
        expect(manager.signinRedirectCallback).toHaveBeenCalledOnce()
        expect(manager.signinRedirect).not.toHaveBeenCalled()
    })

    it('continues to / when the state is not an address of the app', async () => {
        answerCallback(fakeUser({}, { state: 'https://elsewhere.example/' }))

        renderRoutes('/auth/callback?code=abc&state=xyz')

        expect(await screen.findByText('At /')).toBeTruthy()
    })

    it('continues to / when a used code fails but the user is signed in (Back after sign-in)', async () => {
        manager.stored = fakeUser()

        renderRoutes('/auth/callback?code=used&state=used')

        expect(await screen.findByText('At /')).toBeTruthy()
        expect(screen.queryByText(/Sign-in failed/)).toBeNull()
    })

    it('shows the error of a failed callback and offers to sign in again', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined)

        renderRoutes('/auth/callback?code=abc&state=stale')

        expect(await screen.findByText(/No matching state found in storage/)).toBeTruthy()
        act(() => screen.getByRole('button', { name: 'Sign in again' }).click())
        expect(manager.signinRedirect).toHaveBeenCalledWith({ state: '/' })
    })
})
