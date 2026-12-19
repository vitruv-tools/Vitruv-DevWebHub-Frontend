import { stringAsBoolean } from '@vitruv-tools/devwebhub-ui-common'

// ------------------------------------------------------------------------------------------
// These constants are loaded from the environment variables
// Edit /.env to change them
// See https://vite.dev/guide/env-and-mode for details, especially for production usage
// ------------------------------------------------------------------------------------------

function resolveVitruviusServerBaseUrl(): string {
    const configured = import.meta.env.VITE_VITRUVIUS_SERVER_BASE_URL as string | undefined
    if (configured && configured !== 'auto') {
        return configured
    }

    if (typeof window !== 'undefined') {
        return `${window.location.protocol}//${window.location.hostname}:8000/api`
    }

    return 'http://localhost:8000/api'
}

/**
 * Base URL for the VitruviusServer.
 * Use VITE_VITRUVIUS_SERVER_BASE_URL=auto to follow the UI host (localhost or LAN IP).
 */
export const VITRUVIUS_SERVER_BASE_URL = resolveVitruviusServerBaseUrl()

/**
 * Issuer URL of the Keycloak realm users sign in at (joint 001 FR-026), e.g.
 * http://localhost:7668/realms/methodologist, the development realm of VitruvAuthService that
 * `.env.development` names. Without it, sign-in fails with an error.
 */
export const OIDC_AUTHORITY: string = import.meta.env.VITE_OIDC_AUTHORITY ?? ''

/** Public client of the DevWebHub frontend in that realm. */
export const OIDC_CLIENT_ID: string = import.meta.env.VITE_OIDC_CLIENT_ID ?? 'devwebhub-frontend'

/**
 * Base URL of the Methodologist auth API, used only by the old sign-in code until it is deleted
 * (spec 007 T077).
 */
export const AUTH_API_BASE_URL = import.meta.env.VITE_AUTH_API_BASE_URL ?? 'http://localhost:9811'

/**
 * Specifies if multiple selectable objects can be selected when opening a view
 */
export const ALLOW_MULTIPLE_SELECTED_OBJECTS = stringAsBoolean(
    import.meta.env.VITE_ALLOW_MULTIPLE_SELECTED_OBJECTS,
)
