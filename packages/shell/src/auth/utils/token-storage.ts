function profileTokenKey(username: string): string {
    return `profile.token.${username.trim().toLowerCase()}`
}

/**
 * localStorage helpers for the profile tokens of the server's session sync. They prove ownership of
 * a Hub profile and are not reissued on sign-in, so sign-out keeps them (until joint 001 FR-023
 * removes them).
 */
export const tokenStorage = {
    getProfileToken(username: string): string | null {
        return localStorage.getItem(profileTokenKey(username))
    },

    setProfileToken(username: string, token: string): void {
        localStorage.setItem(profileTokenKey(username), token)
    },
}
