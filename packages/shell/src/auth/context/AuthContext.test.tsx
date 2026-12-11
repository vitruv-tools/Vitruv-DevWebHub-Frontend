import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import { AUTH_API_BASE_URL } from '../../base.ts'
import { AuthService } from '../services/auth-service.ts'
import type { AuthTokenResponse, AuthUser } from '../types/auth-types.ts'
import { tokenStorage } from '../utils/token-storage.ts'
import { AuthProvider } from './AuthContext.tsx'
import { type AuthContextValue, useAuth } from './useAuth.ts'

const authBase = AUTH_API_BASE_URL.replace(/\/$/, '')

const storedUser: AuthUser = { id: 'u1', username: 'ada', name: 'Ada Lovelace' }

function tokens(accessToken = 'access'): AuthTokenResponse {
    return {
        access_token: accessToken,
        refresh_token: 'refresh',
        // Longer than the five minutes before expiry at which useTokenRefresh refreshes.
        expires_in: 3600,
        refresh_expires_in: 7200,
        token_type: 'Bearer',
        session_state: 'session',
        scope: 'openid',
        'not-before-policy': 0,
    }
}

function jwt(payload: Record<string, unknown>): string {
    const encode = (value: object) =>
        btoa(JSON.stringify(value)).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_')
    return `${encode({ alg: 'none' })}.${encode(payload)}.signature`
}

async function renderProvider() {
    const latest: { current?: AuthContextValue } = {}
    function Probe() {
        latest.current = useAuth()
        return null
    }
    render(
        <AuthProvider>
            <Probe />
        </AuthProvider>,
    )
    await waitFor(() => expect(latest.current!.isLoading).toBe(false))
    return latest
}

describe('AuthProvider', () => {
    beforeEach(() => {
        localStorage.clear()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
        localStorage.clear()
    })

    it('stays signed out without a stored session and sends no request', async () => {
        const requests = recordRequests()

        const auth = await renderProvider()

        expect(auth.current!.user).toBeNull()
        expect(auth.current!.isAuthenticated).toBe(false)
        expect(requests).toEqual([])
    })

    it('restores the stored user of a valid session without a request', async () => {
        const requests = recordRequests()
        tokenStorage.persistTokens(tokens())
        tokenStorage.setUser(storedUser)

        const auth = await renderProvider()

        expect(auth.current!.user).toEqual(storedUser)
        expect(auth.current!.isAuthenticated).toBe(true)
        expect(requests).toEqual([])
    })

    it("restores a session without a stored user from the auth service's user info", async () => {
        const requests = recordRequests(() =>
            Response.json({
                data: {
                    id: 7,
                    email: 'ada@example.org',
                    firstName: 'Ada',
                    lastName: 'Lovelace',
                    verified: true,
                },
                message: null,
            }),
        )
        tokenStorage.persistTokens(tokens())

        const auth = await renderProvider()

        const expected: AuthUser = {
            id: '7',
            username: 'ada',
            email: 'ada@example.org',
            name: 'Ada Lovelace',
            givenName: 'Ada',
            familyName: 'Lovelace',
            emailVerified: true,
        }
        expect(auth.current!.user).toEqual(expected)
        expect(tokenStorage.getUser()).toEqual(expected)
        expect(requests).toEqual([
            {
                method: 'GET',
                url: `${authBase}/api/v1/users`,
                headers: { authorization: 'Bearer access', 'content-type': 'application/json' },
                body: undefined,
            },
        ])
    })

    it('restores the user from the token claims when user info fails', async () => {
        recordRequests(() => new Response('unavailable', { status: 503 }))
        tokenStorage.persistTokens(
            tokens(jwt({ preferred_username: 'ada', email: 'ada@example.org', name: 'Ada L.' })),
        )

        const auth = await renderProvider()

        expect(auth.current!.user).toMatchObject({
            username: 'ada',
            email: 'ada@example.org',
            name: 'Ada L.',
            emailVerified: false,
        })
        expect(tokenStorage.getUser()).toEqual(auth.current!.user)
    })

    it('restores a user named "user" when user info fails and the token has no claims', async () => {
        recordRequests(() => new Response('unavailable', { status: 503 }))
        tokenStorage.persistTokens(tokens('opaque'))

        const auth = await renderProvider()

        expect(auth.current!.user).toMatchObject({
            username: 'user',
            name: 'user',
            emailVerified: false,
        })
        expect(auth.current!.isAuthenticated).toBe(true)
    })

    it('stays signed out when the stored session has expired, even with a stored user', async () => {
        const requests = recordRequests()
        tokenStorage.persistTokens(tokens())
        localStorage.setItem('auth.access_expires_at', String(Date.now() - 1000))
        localStorage.setItem('auth.refresh_expires_at', String(Date.now() - 1000))
        tokenStorage.setUser(storedUser)

        const auth = await renderProvider()

        expect(auth.current!.user).toBeNull()
        expect(auth.current!.isAuthenticated).toBe(false)
        expect(requests).toEqual([])
    })

    it('signs out when restoring the session fails', async () => {
        recordRequests(() => Response.json({ data: { id: 7, email: 'ada@example.org' } }))
        tokenStorage.persistTokens(tokens())
        vi.spyOn(AuthService, 'setCurrentUser').mockImplementation(() => {
            throw new Error('storage full')
        })
        vi.spyOn(console, 'error').mockImplementation(() => undefined)

        const auth = await renderProvider()

        expect(auth.current!.user).toBeNull()
        expect(tokenStorage.getAccessToken()).toBeNull()
        expect(console.error).toHaveBeenCalledWith('Auth restore failed:', expect.any(Error))
    })

    it('signs in with the demo credentials without a request', async () => {
        const requests = recordRequests()
        const auth = await renderProvider()

        await act(() => auth.current!.signIn('demo', 'demo'))

        expect(auth.current!.user).toMatchObject({ id: 'demo-user', name: 'Demo User' })
        expect(auth.current!.isAuthenticated).toBe(true)
        expect(tokenStorage.getAccessToken()).toBe('demo-access-token')
        expect(requests).toEqual([])
    })

    it('signs in at the auth service and takes the user from the token when user info fails', async () => {
        const accessToken = jwt({
            preferred_username: 'ada',
            email: 'ada@example.org',
            given_name: 'Ada',
            family_name: 'Lovelace',
            email_verified: true,
            scope: 'openid',
        })
        const requests = recordRequests((request) =>
            request.url.endsWith('/login')
                ? Response.json(tokens(accessToken))
                : new Response('unavailable', { status: 503 }),
        )
        const auth = await renderProvider()

        await act(() => auth.current!.signIn('ada@example.org', 'secret'))

        expect(auth.current!.user).toMatchObject({
            username: 'ada',
            email: 'ada@example.org',
            name: 'Ada Lovelace',
            givenName: 'Ada',
            familyName: 'Lovelace',
            emailVerified: true,
            scope: 'openid',
        })
        expect(tokenStorage.getUser()).toEqual(auth.current!.user)
        expect(auth.current!.isAuthenticated).toBe(true)
        expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
            `POST ${authBase}/api/v1/users/login`,
            `GET ${authBase}/api/v1/users`,
        ])
        expect(JSON.parse(requests[0].body!)).toEqual({
            username: 'ada@example.org',
            password: 'secret',
        })
    })

    it('signs out: clears the user and the auth keys, keeps the profile tokens', async () => {
        recordRequests()
        tokenStorage.persistTokens(tokens())
        tokenStorage.setUser(storedUser)
        tokenStorage.setProfileToken('ada', 'profile-secret')
        const auth = await renderProvider()

        await act(() => auth.current!.signOut())

        expect(auth.current!.user).toBeNull()
        expect(auth.current!.isAuthenticated).toBe(false)
        expect(tokenStorage.getAccessToken()).toBeNull()
        expect(tokenStorage.getUser()).toBeNull()
        expect(tokenStorage.getProfileToken('ada')).toBe('profile-secret')
    })

    it('drops the user on an auth:signout event from elsewhere', async () => {
        recordRequests()
        tokenStorage.persistTokens(tokens())
        tokenStorage.setUser(storedUser)
        const auth = await renderProvider()
        expect(auth.current!.user).toEqual(storedUser)

        act(() => {
            globalThis.dispatchEvent(new Event('auth:signout'))
        })

        expect(auth.current!.user).toBeNull()
        expect(auth.current!.isAuthenticated).toBe(false)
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
