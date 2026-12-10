import { vi } from 'vitest'

/** One fetch call as it goes over the wire. */
export interface RecordedRequest {
    method: string
    url: string
    /** Header names in lower case, as fetch sends them, including a content type fetch adds. */
    headers: Record<string, string>
    /** Body as text; undefined when the request has none. */
    body: string | undefined
}

type Responder = (request: Request) => Response | Promise<Response>

/**
 * Replaces the global fetch and records every call (spec 007 PRs 6.2–6.4: the requests of a
 * call must stay the same when it switches to the generated client). `fetch(url, init)` and
 * `fetch(new Request(url, init))` give the same record. Undo it with `vi.unstubAllGlobals()`.
 *
 * @param respond answers each call; 204 without a body by default
 * @returns the records, in call order, filled while the calls run
 */
export function recordRequests(
    respond: Responder = () => new Response(null, { status: 204 }),
): RecordedRequest[] {
    const requests: RecordedRequest[] = []
    vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const request = new Request(input, init)
            const recorded: RecordedRequest = {
                method: request.method,
                url: request.url,
                headers: Object.fromEntries(
                    [...request.headers.entries()].sort(([a], [b]) => a.localeCompare(b)),
                ),
                body: undefined,
            }
            requests.push(recorded)
            if (request.body !== null) recorded.body = await request.clone().text()
            return respond(request)
        }),
    )
    return requests
}
