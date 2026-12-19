import { UserManager, WebStorageStateStore } from 'oidc-client-ts'
import { OIDC_AUTHORITY, OIDC_CLIENT_ID } from '../../base.ts'

let instance: UserManager | undefined

/**
 * The one OpenID Connect client of the app (joint 001 FR-026, research R14): authorization code
 * flow, with PKCE (S256) as the library's default, back to the callback route; tokens in
 * localStorage, so a new tab is signed in without a redirect; renewal with the refresh token.
 */
export function getUserManager(): UserManager {
    const origin = globalThis.location.origin
    instance ??= new UserManager({
        authority: OIDC_AUTHORITY,
        client_id: OIDC_CLIENT_ID,
        redirect_uri: `${origin}/auth/callback`,
        post_logout_redirect_uri: `${origin}/`,
        response_type: 'code',
        scope: 'openid profile email',
        userStore: new WebStorageStateStore({ store: globalThis.localStorage }),
        automaticSilentRenew: true,
    })
    return instance
}
