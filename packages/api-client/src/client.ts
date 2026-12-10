import createClient, { type Client, type Middleware } from 'openapi-fetch'
import { ApiError } from './api-error.ts'
import type { paths } from './generated/schema.d.ts'

export type ApiClient = Client<paths>

export interface ApiClientOptions {
    /** Configured server URL; a trailing `/api` is dropped, because the paths start with `/api/v1/`. */
    baseUrl: string
    /**
     * Session token for the request header. Not called yet: the header is sent once joint 001
     * FR-019 is implemented (backend issue vitruv-tools/Vitruv-DevWebHub-Backend#41, spec 007
     * FR-011); until then requests carry what the hand-written client sends.
     */
    getToken?: () => string | undefined | Promise<string | undefined>
}

/**
 * Turns every non-2xx response and network failure into an ApiError. An abort stays the
 * caller's own AbortError. A 2xx body that cannot be read or parsed is not wrapped.
 */
const errorMiddleware: Middleware = {
    async onResponse({ response }) {
        if (!response.ok) throw await ApiError.fromResponse(response)
        return undefined
    },
    // Called only when fetch itself rejects, not for the ApiError thrown above.
    onError({ error, request }) {
        return request.signal.aborted ? undefined : ApiError.fromNetworkFailure(error)
    },
}

function withoutApiSuffix(url: string): string {
    let result = url
    while (result.endsWith('/')) result = result.slice(0, -1)
    return result.endsWith('/api') ? result.slice(0, -'/api'.length) : result
}

/** Typed client for all paths of `packages/api-client/openapi/VitruviusServer-openapi.yaml`. */
export function createApiClient({ baseUrl }: ApiClientOptions): ApiClient {
    const client = createClient<paths>({
        baseUrl: withoutApiSuffix(baseUrl),
        // openapi-fetch would keep the fetch of this moment; look it up per call instead, so
        // test stubs made after the client exists (request recorder) see the call.
        fetch: (request) => globalThis.fetch(request),
    })
    client.use(errorMiddleware)
    return client
}
