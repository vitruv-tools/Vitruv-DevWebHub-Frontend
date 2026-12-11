import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthTokenResponse, AuthUser } from '../types/auth-types.ts'
import { tokenStorage } from './token-storage.ts'

const tokens: AuthTokenResponse = {
    access_token: 'access',
    refresh_token: 'refresh',
    expires_in: 300,
    refresh_expires_in: 3600,
    token_type: 'Bearer',
    session_state: 'session',
    scope: 'openid profile',
    'not-before-policy': 7,
}

const user: AuthUser = { id: 'u1', username: 'ada', email: 'ada@example.org', name: 'Ada' }

function storedEntries(): Record<string, string | null> {
    const entries: Record<string, string | null> = {}
    for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index)!
        entries[key] = localStorage.getItem(key)
    }
    return entries
}

describe('tokenStorage', () => {
    beforeEach(() => {
        localStorage.clear()
        vi.useFakeTimers({ now: 1_000_000 })
    })

    afterEach(() => {
        vi.useRealTimers()
        localStorage.clear()
    })

    it('stores the tokens and their expiry times under the auth.* keys', () => {
        tokenStorage.persistTokens(tokens)

        expect(storedEntries()).toEqual({
            'auth.access_token': 'access',
            'auth.refresh_token': 'refresh',
            'auth.expires_in': '300',
            'auth.refresh_expires_in': '3600',
            'auth.token_type': 'Bearer',
            'auth.session_state': 'session',
            'auth.scope': 'openid profile',
            'auth.not_before_policy': '7',
            'auth.access_expires_at': String(1_000_000 + 300_000),
            'auth.refresh_expires_at': String(1_000_000 + 3_600_000),
        })
    })

    it('reads the stored tokens and expiry times back', () => {
        tokenStorage.persistTokens(tokens)

        expect(tokenStorage.getAccessToken()).toBe('access')
        expect(tokenStorage.getRefreshToken()).toBe('refresh')
        expect(tokenStorage.getAccessExpiresAt()).toBe(1_300_000)
        expect(tokenStorage.getRefreshExpiresAt()).toBe(4_600_000)
    })

    it('returns null for missing or unreadable values', () => {
        expect(tokenStorage.getAccessToken()).toBeNull()
        expect(tokenStorage.getRefreshToken()).toBeNull()
        expect(tokenStorage.getAccessExpiresAt()).toBeNull()
        expect(tokenStorage.getRefreshExpiresAt()).toBeNull()
        expect(tokenStorage.getUser()).toBeNull()

        localStorage.setItem('auth.access_expires_at', 'soon')
        localStorage.setItem('auth.refresh_expires_at', 'later')
        localStorage.setItem('auth.user', '{not json')

        expect(tokenStorage.getAccessExpiresAt()).toBeNull()
        expect(tokenStorage.getRefreshExpiresAt()).toBeNull()
        expect(tokenStorage.getUser()).toBeNull()
    })

    it('stores the user as JSON under auth.user', () => {
        tokenStorage.setUser(user)

        expect(JSON.parse(localStorage.getItem('auth.user')!)).toEqual(user)
        expect(tokenStorage.getUser()).toEqual(user)
    })

    it('stores profile tokens under profile.token.<lower-case username>', () => {
        tokenStorage.setProfileToken('  Ada.Lovelace ', 'secret')

        expect(storedEntries()).toEqual({ 'profile.token.ada.lovelace': 'secret' })
        expect(tokenStorage.getProfileToken('ADA.LOVELACE')).toBe('secret')
        expect(tokenStorage.getProfileToken('grace')).toBeNull()
    })

    it('clears the session keys but keeps profile tokens, local accounts and other keys', () => {
        tokenStorage.persistTokens(tokens)
        tokenStorage.setUser(user)
        tokenStorage.setProfileToken('ada', 'secret')
        localStorage.setItem('auth.local-users', '[]')
        localStorage.setItem('selectedResourceId', 'r1')

        tokenStorage.clear()

        expect(storedEntries()).toEqual({
            'profile.token.ada': 'secret',
            'auth.local-users': '[]',
            selectedResourceId: 'r1',
        })
    })
})
