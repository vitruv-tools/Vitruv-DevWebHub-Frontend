/** The signed-in user, from the ID-token claims of Keycloak (joint 001 FR-026). */
export type AuthUser = {
    /** Keycloak's `sub`. */
    id: string
    username: string
    email?: string
    name?: string
    givenName?: string
    familyName?: string
    emailVerified?: boolean
    scope?: string
}
