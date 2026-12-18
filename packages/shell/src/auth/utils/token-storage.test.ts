import { afterEach, describe, expect, it } from 'vitest'
import { tokenStorage } from './token-storage.ts'

describe('tokenStorage', () => {
    afterEach(() => {
        localStorage.clear()
    })

    it('stores profile tokens under profile.token.<lower-case username>', () => {
        tokenStorage.setProfileToken('  Ada.Lovelace ', 'secret')

        expect(Object.keys(localStorage)).toEqual(['profile.token.ada.lovelace'])
        expect(tokenStorage.getProfileToken('ADA.LOVELACE')).toBe('secret')
        expect(tokenStorage.getProfileToken('grace')).toBeNull()
    })
})
