import { describe, expect, it } from 'vitest'
import {
    ALLOW_MULTIPLE_SELECTED_OBJECTS,
    OIDC_AUTHORITY,
    OIDC_CLIENT_ID,
    VITRUVIUS_SERVER_BASE_URL,
} from './base'

describe('test if base.ts constants are loaded correctly', () => {
    it('should have correct VITRUVIUS_SERVER_BASE_URL value', () => {
        expect(VITRUVIUS_SERVER_BASE_URL).toBe('http://localhost:8000/api')
    })

    it('should have the OpenID Connect realm and client of .env.test', () => {
        expect(OIDC_AUTHORITY).toBe('http://localhost:7668/realms/methodologist')
        expect(OIDC_CLIENT_ID).toBe('devwebhub-frontend')
    })

    it('should have correct ALLOW_MULTIPLE_SELECTED_OBJECTS value', () => {
        expect(ALLOW_MULTIPLE_SELECTED_OBJECTS).toBe(true)
    })
})
