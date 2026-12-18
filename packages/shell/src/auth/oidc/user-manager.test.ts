import { describe, expect, it, vi } from 'vitest'
import {
    FakeUserManager,
    fakeOidcClient,
} from '../../../../../src/test-helper/fake-user-manager.ts'
import { getUserManager } from './user-manager.ts'

vi.mock('oidc-client-ts', async () => {
    const { fakeOidcClient } = await import('../../../../../src/test-helper/fake-user-manager.ts')
    return fakeOidcClient
})

describe('getUserManager (research R14)', () => {
    it('creates one UserManager for the realm of .env.test with PKCE, the callback route and localStorage', () => {
        const manager = getUserManager() as unknown as FakeUserManager

        expect(getUserManager()).toBe(manager)
        expect(manager.settings).toEqual({
            authority: 'http://localhost:7668/realms/methodologist',
            client_id: 'devwebhub-frontend',
            redirect_uri: `${globalThis.location.origin}/auth/callback`,
            post_logout_redirect_uri: `${globalThis.location.origin}/`,
            response_type: 'code',
            scope: 'openid profile email',
            userStore: expect.any(fakeOidcClient.WebStorageStateStore),
            automaticSilentRenew: true,
        })
        expect(
            (manager.settings!.userStore as unknown as { options: { store: Storage } }).options
                .store,
        ).toBe(globalThis.localStorage)
    })
})
