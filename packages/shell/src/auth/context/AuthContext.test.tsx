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
        vi.useRealTimers()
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

    it('renews once when the token expires again while it is being renewed', async () => {
        manager.stored = fakeUser()
        const auth = await renderProvider()
        let finish: (user: User) => void = () => undefined
        manager.signinSilent.mockImplementation(
            () => new Promise<User | null>((resolve) => (finish = resolve)),
        )

        act(() => {
            manager.raise('expired')
            manager.raise('expired')
        })
        await act(async () => finish(fakeUser({}, { accessToken: 'access-2' })))

        expect(manager.signinSilent).toHaveBeenCalledOnce()
        expect(auth.current!.getAccessToken()).toBe('access-2')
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

    it('retries a renewal without answer every 30 seconds while the browser stays online', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        manager.stored = fakeUser({}, { expired: true })
        manager.signinSilent.mockRejectedValueOnce(new TypeError('Failed to fetch'))
        const auth = await renderProvider()
        expect(manager.signinSilent).toHaveBeenCalledOnce()

        manager.signinSilent.mockResolvedValueOnce(fakeUser({}, { accessToken: 'access-2' }))
        await act(async () => vi.advanceTimersByTimeAsync(30_000))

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

describe('several tabs share the stored user', () => {
    const userKey = 'oidc.user:http://localhost:7668/realms/methodologist:devwebhub-frontend'

    /** Another tab stores `user` (or removes it): the browser sends this tab a storage event. */
    function otherTabStores(user: User | null, key: string | null = userKey) {
        manager.stored = user
        act(() => {
            globalThis.dispatchEvent(
                new StorageEvent('storage', {
                    key,
                    newValue: user ? '{}' : null,
                    storageArea: localStorage,
                }),
            )
        })
    }

    let reload: ReturnType<typeof vi.fn>

    beforeEach(() => {
        manager = new FakeUserManager()
        reload = vi.fn()
        vi.stubGlobal('location', { ...globalThis.location, reload })
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('takes the token that another tab renewed', async () => {
        manager.stored = fakeUser()
        const auth = await renderProvider()

        const renewed = fakeUser({}, { accessToken: 'access-2' })
        otherTabStores(renewed)

        await waitFor(() => expect(auth.current!.getAccessToken()).toBe('access-2'))
        expect(manager.events.load).toHaveBeenCalledWith(renewed)
        expect(reload).not.toHaveBeenCalled()
    })

    it('shows that another tab signed out and signs in again only when asked', async () => {
        manager.stored = fakeUser()
        renderRoutes('/editor')
        expect(await screen.findByText('At /editor')).toBeTruthy()

        otherTabStores(null)

        expect(await screen.findByText(/signed out in another tab/)).toBeTruthy()
        expect(screen.queryByText(/^At /)).toBeNull()
        expect(manager.removeUser).toHaveBeenCalled()
        expect(manager.signinRedirect).not.toHaveBeenCalled()

        act(() => screen.getByRole('button', { name: 'Sign in again' }).click())
        expect(manager.signinRedirect).toHaveBeenCalledWith({ state: '/editor' })
        expect(manager.signinRedirect).toHaveBeenCalledOnce()
    })

    it('reloads when another tab signs in as someone else', async () => {
        manager.stored = fakeUser()
        await renderProvider()

        otherTabStores(fakeUser({ sub: 'sub-grace', email: 'grace@example.org' }))

        await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    })

    it('reloads when another tab signs in after this tab was signed out', async () => {
        await renderProvider()

        otherTabStores(fakeUser())

        await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    })

    it('stays signed out when a renewal in flight stores the user after another tab signed out', async () => {
        manager.stored = fakeUser()
        renderRoutes('/editor')
        expect(await screen.findByText('At /editor')).toBeTruthy()
        otherTabStores(null)
        expect(await screen.findByText(/signed out in another tab/)).toBeTruthy()

        // The library stores the renewed user and raises userLoaded.
        act(() => manager.load(fakeUser({}, { accessToken: 'access-2' })))

        await waitFor(() => expect(manager.removeUser).toHaveBeenCalled())
        expect(manager.stored).toBeNull()
        expect(screen.getByText(/signed out in another tab/)).toBeTruthy()
        expect(screen.queryByText(/^At /)).toBeNull()
    })

    it('ignores other tabs and drops a renewed user while it leaves for Keycloak', async () => {
        manager.stored = fakeUser()
        renderRoutes('/editor')
        expect(await screen.findByText('At /editor')).toBeTruthy()
        act(() => screen.getByRole('button', { name: 'Sign out' }).click())
        await waitFor(() => expect(manager.signoutRedirect).toHaveBeenCalled())

        // Another tab renewed in the meantime, and so did this tab.
        otherTabStores(fakeUser({}, { accessToken: 'access-2' }))
        act(() => manager.load(fakeUser({}, { accessToken: 'access-3' })))

        await waitFor(() => expect(manager.removeUser).toHaveBeenCalledTimes(2))
        expect(reload).not.toHaveBeenCalled()
        expect(manager.signinRedirect).not.toHaveBeenCalled()
    })

    it('takes what another tab stored while this tab was loading, without reloading', async () => {
        let finishLoading = (_user: User | null) => undefined as void
        manager.getUser.mockImplementationOnce(
            () => new Promise<User | null>((resolve) => (finishLoading = resolve)),
        )
        const authRef: { current?: AuthContextValue } = {}
        render(
            <AuthProvider userManager={manager as unknown as UserManager}>
                <Probe report={(auth) => (authRef.current = auth)} />
            </AuthProvider>,
        )

        otherTabStores(fakeUser({}, { accessToken: 'access-2' }))
        await act(async () => finishLoading(fakeUser()))

        await waitFor(() => expect(authRef.current!.getAccessToken()).toBe('access-2'))
        expect(reload).not.toHaveBeenCalled()
    })

    it('notices a sign-out in another tab while this tab was loading', async () => {
        // Reads answer late, with what was stored when they were made (strict mode reads twice).
        let finishLoading = () => undefined as void
        const loading = new Promise<void>((resolve) => (finishLoading = resolve))
        manager.getUser.mockImplementation(() => {
            const read = manager.stored
            return loading.then(() => read)
        })
        manager.stored = fakeUser()
        renderRoutes('/editor')

        otherTabStores(null)
        await act(async () => finishLoading())

        expect(await screen.findByText(/signed out in another tab/)).toBeTruthy()
        expect(screen.queryByText(/^At /)).toBeNull()
    })

    it('treats clearing localStorage in another tab as a sign-out', async () => {
        manager.stored = fakeUser()
        renderRoutes('/editor')
        expect(await screen.findByText('At /editor')).toBeTruthy()

        otherTabStores(null, null)

        expect(await screen.findByText(/signed out in another tab/)).toBeTruthy()
    })

    it('keeps a token another tab renewed when its own renewal gets no answer', async () => {
        manager.stored = fakeUser()
        const auth = await renderProvider()
        let fail: (error: unknown) => void = () => undefined
        manager.signinSilent.mockImplementationOnce(
            () => new Promise<User | null>((_resolve, reject) => (fail = reject)),
        )
        act(() => manager.raise('expired'))

        otherTabStores(fakeUser({}, { accessToken: 'access-2' }))
        await waitFor(() => expect(auth.current!.getAccessToken()).toBe('access-2'))
        await act(async () => fail(new TypeError('Failed to fetch')))

        expect(auth.current!.getAccessToken()).toBe('access-2')
    })

    it('signs out when another tab removes the user, even if a renewal here stored it again', async () => {
        manager.stored = fakeUser()
        renderRoutes('/editor')
        expect(await screen.findByText('At /editor')).toBeTruthy()

        // The removal event arrives after a renewal of this tab stored the user again.
        manager.stored = fakeUser({}, { accessToken: 'access-2' })
        act(() => {
            globalThis.dispatchEvent(
                new StorageEvent('storage', {
                    key: userKey,
                    newValue: null,
                    storageArea: localStorage,
                }),
            )
        })

        expect(await screen.findByText(/signed out in another tab/)).toBeTruthy()
        expect(manager.stored).toBeNull()
    })

    it('ignores other keys of localStorage', async () => {
        manager.stored = fakeUser()
        await renderProvider()
        manager.getUser.mockClear()

        otherTabStores(fakeUser({ sub: 'sub-grace' }), 'profile.token.ada')

        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(manager.getUser).not.toHaveBeenCalled()
        expect(reload).not.toHaveBeenCalled()
    })
})
