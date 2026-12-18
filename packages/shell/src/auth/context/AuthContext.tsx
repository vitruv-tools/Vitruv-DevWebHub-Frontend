import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User, UserManager } from 'oidc-client-ts'
import { AuthContext, type AuthContextValue } from './useAuth.ts'
import { getUserManager } from '../oidc/user-manager.ts'
import type { AuthUser } from '../types/auth-types.ts'

/**
 * The user from the ID-token claims. The username stays the e-mail local part until the server
 * keys profiles by `sub` (joint 001 FR-020, FR-025, FR-027; research R14), so existing profiles
 * keep matching.
 */
function toAuthUser({ profile, scope }: User): AuthUser {
    const fullName = [profile.given_name, profile.family_name].filter(Boolean).join(' ')
    return {
        id: profile.sub,
        username: profile.email?.split('@')[0] || profile.preferred_username || profile.sub,
        email: profile.email,
        name: profile.name || fullName || profile.email,
        givenName: profile.given_name,
        familyName: profile.family_name,
        emailVerified: profile.email_verified === true,
        scope,
    }
}

/** A path of this app; anything else (another origin, a missing state) continues to `/`. */
function appAddress(state: unknown): string {
    return typeof state === 'string' && state.startsWith('/') && !state.startsWith('//')
        ? state
        : '/'
}

/** An answer of Keycloak's token endpoint (oidc-client-ts `ErrorResponse`), not a network failure. */
function rejectedByKeycloak(error: unknown): boolean {
    return error instanceof Error && typeof (error as { error?: unknown }).error === 'string'
}

/** The old sign-in kept tokens, the user and browser accounts with passwords under `auth.*`. */
function removeOldSignIn(): void {
    for (const key of Object.keys(localStorage)) {
        if (key.startsWith('auth.')) localStorage.removeItem(key)
    }
}

type Props = {
    children: ReactNode
    /** For tests; the app uses the one of `getUserManager`. */
    userManager?: UserManager
}

/**
 * Session of the shell, signed in with OpenID Connect at the shared Keycloak (joint 001 FR-026):
 * restores the stored user, renews the access token with the refresh token, and signs in and out
 * by redirects to Keycloak.
 */
export function AuthProvider({ children, userManager = getUserManager() }: Props) {
    const [oidcUser, setOidcUser] = useState<User | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isSigningOut, setIsSigningOut] = useState(false)
    const latestUser = useRef<User | null>(null)
    const renewal = useRef<Promise<User | null> | undefined>(undefined)
    const callback = useRef<Promise<string> | undefined>(undefined)

    // Renews with the refresh token. If Keycloak refuses it (e.g. the session ended), the user is
    // signed out; without an answer (offline, timeout) the user stays, and the renewal is retried
    // when the browser is online again.
    const renewOrSignOut = useCallback(
        (user: User) => {
            renewal.current ??= userManager
                .signinSilent()
                .catch(async (error: unknown) => {
                    if (user.refresh_token && !rejectedByKeycloak(error)) return user
                    await userManager.removeUser()
                    return null
                })
                .finally(() => (renewal.current = undefined))
            return renewal.current
        },
        [userManager],
    )

    useEffect(() => {
        let active = true
        const show = (user: User | null) => {
            latestUser.current = user
            if (active) setOidcUser(user)
        }
        const onUnloaded = () => show(null)
        const onExpired = () => {
            const user = latestUser.current
            if (user) void renewOrSignOut(user).then(show)
        }
        const onOnline = () => {
            if (latestUser.current?.expired) onExpired()
        }
        // Back from Keycloak's page, the browser may restore this page with a redirect in progress.
        const onPageShow = (event: PageTransitionEvent) => {
            if (event.persisted) globalThis.location.reload()
        }
        userManager.events.addUserLoaded(show)
        userManager.events.addUserUnloaded(onUnloaded)
        userManager.events.addAccessTokenExpired(onExpired)
        globalThis.addEventListener('online', onOnline)
        globalThis.addEventListener('pageshow', onPageShow)

        removeOldSignIn()
        // Drops the request state of sign-ins that never came back (older than 15 minutes).
        void userManager.clearStaleState()
        void userManager
            .getUser()
            .then((user) => (user?.expired ? renewOrSignOut(user) : user))
            .then(show)
            .finally(() => active && setIsLoading(false))

        return () => {
            active = false
            userManager.events.removeUserLoaded(show)
            userManager.events.removeUserUnloaded(onUnloaded)
            userManager.events.removeAccessTokenExpired(onExpired)
            globalThis.removeEventListener('online', onOnline)
            globalThis.removeEventListener('pageshow', onPageShow)
        }
    }, [userManager, renewOrSignOut])

    const signIn = useCallback(
        (returnTo: string) => userManager.signinRedirect({ state: returnTo }),
        [userManager],
    )

    // The library removes the user before it leaves for Keycloak; while it does, the session counts
    // as loading, so RequireAuth does not start a new sign-in that would cancel the sign-out. If
    // the redirect fails, the user is signed out here and RequireAuth starts a new sign-in.
    const signOut = useCallback(async () => {
        setIsSigningOut(true)
        try {
            await userManager.signoutRedirect()
        } catch (error) {
            console.error('Sign-out at Keycloak failed:', error)
            setIsSigningOut(false)
        }
    }, [userManager])

    const getAccessToken = useCallback(() => latestUser.current?.access_token, [])

    // Once per page load: React's strict mode runs the callback route's effect twice, and the
    // authorization code can be redeemed only once. A used code (the browser's Back button after
    // sign-in) fails, but a signed-in user just continues to `/`.
    const completeSignIn = useCallback(() => {
        callback.current ??= userManager.signinRedirectCallback().then(
            (user) => appAddress(user.state),
            async (error: unknown) => {
                const user = await userManager.getUser()
                if (user && !user.expired) return '/'
                throw error
            },
        )
        return callback.current
    }, [userManager])

    const value = useMemo<AuthContextValue>(
        () => ({
            user: oidcUser ? toAuthUser(oidcUser) : null,
            // Users that Keycloak refuses to renew are removed; an expired one waits for the network.
            isAuthenticated: !!oidcUser,
            isLoading: isLoading || isSigningOut,
            signIn,
            signOut,
            getAccessToken,
            completeSignIn,
        }),
        [oidcUser, isLoading, isSigningOut, signIn, signOut, getAccessToken, completeSignIn],
    )

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
