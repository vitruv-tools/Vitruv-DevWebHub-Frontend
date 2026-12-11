import { createApiClient, type ApiClient } from '@vitruv-tools/devwebhub-api-client'

type Middleware = Parameters<ApiClient['use']>[0]

/**
 * The generated client as the Hub uses it. `onError` gets the response text of every failed
 * request and the message of every network failure, as the callback of the hand-written client
 * did, so the error notifications keep their text.
 */
export function createHubClient(baseUrl: string, onError: (message: string) => void): ApiClient {
    const client = createApiClient({ baseUrl })
    // openapi-fetch runs onResponse and onError from the last middleware to the first, so this
    // one sees the response before the client's own middleware turns it into an ApiError.
    const reportErrors: Middleware = {
        async onResponse({ response }) {
            if (!response.ok) onError(await response.clone().text())
            return undefined
        },
        onError({ error }) {
            onError(error instanceof Error ? error.message : String(error))
            return undefined
        },
    }
    client.use(reportErrors)
    return client
}
