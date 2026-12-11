import { type ApiClient, createApiClient } from '@vitruv-tools/devwebhub-api-client'

/**
 * Generated client of the editor (spec 007 PR 6.3). Like the hand-written client before it, it
 * reports each failed request to `onError`: the response text of an error status, or the message
 * of a network failure. The request still rejects, with an `ApiError`.
 *
 * @param baseUrl configured server URL
 * @param onError shows the message to the user
 */
export function createEditorApiClient(
    baseUrl: string,
    onError: (message: string) => void,
): ApiClient {
    const client = createApiClient({ baseUrl })
    // openapi-fetch runs response and error middleware in reverse order of registration, so this
    // one sees the response and the network failure before the client turns them into an ApiError.
    client.use({
        async onResponse({ response }) {
            if (!response.ok) onError(await response.clone().text())
            return undefined
        },
        onError({ error }) {
            onError(error instanceof Error ? error.message : String(error))
            return undefined
        },
    })
    return client
}
