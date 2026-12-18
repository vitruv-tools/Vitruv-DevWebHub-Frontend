import { createContext, useContext } from 'react'
import type { AuthUser } from '../types/auth-types.ts'

export type AuthContextValue = {
    user: AuthUser | null
    isAuthenticated: boolean
    isLoading: boolean
    /** Another tab signed out; `RequireAuth` signs in again only when asked. */
    signedOutInOtherTab: boolean
    /** Redirects to Keycloak's sign-in page; afterwards the app opens `returnTo`. */
    signIn: (returnTo: string) => Promise<void>
    /** Ends the session here and at Keycloak; a failure is logged, not thrown. */
    signOut: () => Promise<void>
    /** The current access token, for `createApiClient({ getToken })`. */
    getAccessToken: () => string | undefined
    /** Completes the sign-in at the callback route; resolves to the address to continue to. */
    completeSignIn: () => Promise<string>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function useAuth(): AuthContextValue {
    const context = useContext(AuthContext)
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider')
    }
    return context
}
