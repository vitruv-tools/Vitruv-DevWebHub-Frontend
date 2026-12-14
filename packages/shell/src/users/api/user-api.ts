import { createApiClient } from '@vitruv-tools/devwebhub-api-client'
import { VITRUVIUS_SERVER_BASE_URL } from '../../base.ts'
import { tokenStorage } from '../../auth/utils/token-storage.ts'

export type UserProfile = {
    id: string
    username: string
    displayName?: string | null
    email?: string | null
    createdAt?: string | null
    lastLoginAt?: string | null
    metamodels: string[]
    profileToken?: string | null
}

export type KnowledgeMetamodel = {
    name: string
    label: string
}

// Callers handle failures themselves (ApiError), so unlike the editor and the Hub the shell
// needs no middleware that reports them.
const client = createApiClient({ baseUrl: VITRUVIUS_SERVER_BASE_URL })

// openapi-fetch sets Content-Type only for a body; the hand-written code sent it on every request.
const jsonContent = { 'Content-Type': 'application/json' }

function profileHeaders(username: string): { 'X-Profile-Token'?: string } {
    const token = tokenStorage.getProfileToken(username)
    return token ? { 'X-Profile-Token': token } : {}
}

export function persistProfileToken(profile: UserProfile): void {
    if (profile.profileToken) {
        tokenStorage.setProfileToken(profile.username, profile.profileToken)
    }
}

export async function syncUserSession(
    user: {
        username: string
        name?: string
        email?: string
    },
    signal?: AbortSignal,
): Promise<UserProfile> {
    const { data } = await client.POST('/api/v1/users/session', {
        params: { header: profileHeaders(user.username) },
        body: {
            username: user.username,
            displayName: user.name || user.username,
            email: user.email ?? null,
        },
        signal,
    })
    return data as UserProfile
}

export async function getUserProfile(username: string): Promise<UserProfile> {
    const { data } = await client.GET('/api/v1/users/{username}', {
        params: { path: { username }, header: profileHeaders(username) },
        headers: jsonContent,
    })
    return data as UserProfile
}

/** Directory of users: username and display name only. */
export async function listUsers(signal?: AbortSignal): Promise<UserProfile[]> {
    const { data } = await client.GET('/api/v1/users', { headers: jsonContent, signal })
    return data as UserProfile[]
}

export async function listKnowledgeMetamodels(signal?: AbortSignal): Promise<KnowledgeMetamodel[]> {
    const { data } = await client.GET('/api/v1/users/knowledge-metamodels', {
        headers: jsonContent,
        signal,
    })
    return data as KnowledgeMetamodel[]
}

export async function updateUserMetamodels(
    username: string,
    metamodels: string[],
): Promise<UserProfile> {
    const { data } = await client.PUT('/api/v1/users/{username}/metamodels', {
        params: { path: { username }, header: profileHeaders(username) },
        body: { metamodels },
    })
    return data as UserProfile
}
