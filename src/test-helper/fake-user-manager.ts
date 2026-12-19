import { vi } from 'vitest'
import type { User, UserManagerSettings } from 'oidc-client-ts'

type Handler = (user: User) => void

/**
 * Stand-in for the `UserManager` of oidc-client-ts: `stored` is the user in storage, the methods
 * are spies, and `raise` fires the library's events. `latest` is the last instance created, for
 * tests that mock the library module (`vi.mock('oidc-client-ts', () => fakeOidcClient)`).
 */
export class FakeUserManager {
    static latest: FakeUserManager | undefined

    stored: User | null = null
    private readonly handlers = {
        loaded: new Set<Handler>(),
        unloaded: new Set<() => void>(),
        expired: new Set<() => void>(),
    }

    readonly events = {
        addUserLoaded: (handler: Handler) => this.handlers.loaded.add(handler),
        removeUserLoaded: (handler: Handler) => this.handlers.loaded.delete(handler),
        addUserUnloaded: (handler: () => void) => this.handlers.unloaded.add(handler),
        removeUserUnloaded: (handler: () => void) => this.handlers.unloaded.delete(handler),
        addAccessTokenExpired: (handler: () => void) => this.handlers.expired.add(handler),
        removeAccessTokenExpired: (handler: () => void) => this.handlers.expired.delete(handler),
        // The library also (re)arms or stops its token timers here.
        load: vi.fn(async (user: User) => this.raise('loaded', user)),
        unload: vi.fn(async () => this.raise('unloaded')),
    }

    getUser = vi.fn(async () => this.stored)
    clearStaleState = vi.fn(async () => undefined)
    signinRedirect = vi.fn(async (_args?: { state?: unknown }) => undefined)
    signinRedirectCallback = vi.fn(async (): Promise<User> => {
        throw new Error('No matching state found in storage')
    })
    // Keycloak refuses the refresh token, as oidc-client-ts reports it (ErrorResponse).
    signinSilent = vi.fn(async (): Promise<User | null> => {
        throw Object.assign(new Error('Token is not active'), { error: 'invalid_grant' })
    })
    // Like the library: remove the user, then leave for Keycloak (here: never return).
    signoutRedirect = vi.fn(async () => {
        await this.removeUser()
        await new Promise(() => undefined)
    })
    removeUser = vi.fn(async () => {
        this.stored = null
        this.raise('unloaded')
    })

    constructor(readonly settings?: UserManagerSettings) {
        FakeUserManager.latest = this
    }

    /** Signs the user in as the library does: store it, then raise `userLoaded`. */
    load(user: User): void {
        this.stored = user
        this.raise('loaded', user)
    }

    raise(event: 'loaded' | 'unloaded' | 'expired', user?: User): void {
        for (const handler of this.handlers[event]) handler(user!)
    }
}

/** An oidc-client-ts user with the ID-token claims of Ada; `overrides` replace claims. */
export function fakeUser(
    overrides: Record<string, unknown> = {},
    { state, expired = false, accessToken = 'access-1' } = {} as {
        state?: unknown
        expired?: boolean
        accessToken?: string
    },
): User {
    return {
        profile: {
            sub: 'sub-ada',
            preferred_username: 'ada.lovelace',
            email: 'ada@example.org',
            given_name: 'Ada',
            family_name: 'Lovelace',
            name: 'Ada Lovelace',
            ...overrides,
        },
        access_token: accessToken,
        refresh_token: 'refresh-1',
        id_token: 'id-1',
        scope: 'openid profile email',
        expired,
        state,
    } as unknown as User
}

export class FakeWebStorageStateStore {
    constructor(readonly options: { store: Storage }) {}
}

/** Replacement for the `oidc-client-ts` module. */
export const fakeOidcClient = {
    UserManager: FakeUserManager,
    WebStorageStateStore: FakeWebStorageStateStore,
}
