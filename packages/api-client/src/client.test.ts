import { describe, it, expect, vi, afterEach, type Mock } from 'vitest'
import { ApiError } from './api-error.ts'
import { createApiClient } from './client.ts'

// Spec 007 contracts/api-client.md: the generated client and its error boundary.
type Fetch = (input: Request) => Promise<Response>

let fetchMock: Mock<Fetch>

function clientRespondingWith(
    respond: Fetch,
    baseUrl = 'http://localhost:8000/api',
    getToken?: () => string | undefined,
) {
    fetchMock = vi.fn<Fetch>(respond)
    vi.stubGlobal('fetch', fetchMock)
    return createApiClient({ baseUrl, getToken })
}

const json = (body: unknown, status = 200, contentType = 'application/json') =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': contentType } })

const sentRequest = () => fetchMock.mock.calls[0][0]

/** Runs the call and returns what it rejected with. */
async function rejectionOf(call: Promise<unknown>): Promise<ApiError> {
    const error = await call.then(
        () => undefined,
        (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(ApiError)
    return error as ApiError
}

describe('createApiClient', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it.each([
        ['ending in /api', 'http://localhost:8000/api'],
        ['ending in /api/', 'http://localhost:8000/api/'],
        ['without /api', 'http://localhost:8000'],
    ])('calls <base URL without /api>/api/v1/... for a base URL %s', async (_, baseUrl) => {
        const vsums = [{ id: 'v1', name: 'Family' }]
        const client = clientRespondingWith(async () => json(vsums), baseUrl)

        const { data } = await client.GET('/api/v1/vsums')

        expect(sentRequest().method).toBe('GET')
        expect(sentRequest().url).toBe('http://localhost:8000/api/v1/vsums')
        expect(data).toEqual(vsums)
    })

    it('fills path parameters and sends the body as JSON', async () => {
        const client = clientRespondingWith(async () => json({ id: 'c1' }, 201))

        await client.POST('/api/v1/inconsistencies/{id}/comments', {
            params: { path: { id: 'i 1' } },
            body: { body: 'Looks wrong' },
        })

        const request = sentRequest()
        expect(request.method).toBe('POST')
        expect(request.url).toBe('http://localhost:8000/api/v1/inconsistencies/i%201/comments')
        expect(request.headers.get('Content-Type')).toBe('application/json')
        expect(await request.text()).toBe('{"body":"Looks wrong"}')
    })

    it('sends no session header and does not ask for a token yet (backend issue #41)', async () => {
        const getToken = vi.fn(() => 'token')
        const client = clientRespondingWith(async () => json([]), undefined, getToken)

        await client.GET('/api/v1/vsums')

        expect(sentRequest().headers.has('Authorization')).toBe(false)
        expect(getToken).not.toHaveBeenCalled()
    })

    it('throws ApiError with the text for a non-2xx plain response', async () => {
        const client = clientRespondingWith(
            async () => new Response('Could not write the constraints', { status: 500 }),
        )

        const error = await rejectionOf(client.GET('/api/v1/vsums'))

        expect(error).toMatchObject({
            status: 500,
            code: undefined,
            detail: 'Could not write the constraints',
            rawText: 'Could not write the constraints',
            message: 'Could not write the constraints',
        })
    })

    it('takes code and detail from an application/problem+json response', async () => {
        const problem = { title: 'Conflict', status: 409, code: 'VSUM_NAME_TAKEN', detail: 'Taken' }
        const client = clientRespondingWith(async () =>
            json(problem, 409, 'application/problem+json'),
        )

        const error = await rejectionOf(client.GET('/api/v1/vsums'))

        expect(error).toMatchObject({
            status: 409,
            code: 'VSUM_NAME_TAKEN',
            detail: 'Taken',
            rawText: JSON.stringify(problem),
            message: 'Taken',
        })
    })

    it('leaves code undefined for a JSON body that is not application/problem+json', async () => {
        const client = clientRespondingWith(async () => json({ code: 'X', detail: 'D' }, 400))

        const error = await rejectionOf(client.GET('/api/v1/vsums'))

        expect(error.code).toBeUndefined()
        expect(error.detail).toBe('{"code":"X","detail":"D"}')
    })

    it('keeps the raw text when a problem+json body is not valid JSON', async () => {
        const client = clientRespondingWith(
            async () =>
                new Response('{broken', {
                    status: 502,
                    headers: { 'Content-Type': 'application/problem+json' },
                }),
        )

        const error = await rejectionOf(client.GET('/api/v1/vsums'))

        expect(error).toMatchObject({ status: 502, code: undefined, detail: '{broken' })
    })

    it('names the status when a non-2xx response has no body', async () => {
        const client = clientRespondingWith(async () => new Response(null, { status: 404 }))

        const error = await rejectionOf(client.GET('/api/v1/vsums'))

        expect(error).toMatchObject({ status: 404, detail: '', rawText: '', message: 'HTTP 404' })
    })

    it('returns a 2xx response without throwing', async () => {
        const client = clientRespondingWith(async () => new Response(null, { status: 204 }))

        await expect(
            client.DELETE('/api/v1/vsums/{vsumId}', { params: { path: { vsumId: 'v1' } } }),
        ).resolves.toMatchObject({ data: undefined })
    })

    it('uses the fetch of the moment of the call, so a later stub records it', async () => {
        const client = createApiClient({ baseUrl: 'http://localhost:8000/api' })
        const lateFetch = vi.fn<Fetch>(async () => json([]))
        vi.stubGlobal('fetch', lateFetch)

        await client.GET('/api/v1/vsums')

        expect(lateFetch).toHaveBeenCalledTimes(1)
    })

    it('rethrows an abort as it is, not as ApiError', async () => {
        const client = clientRespondingWith(async (request) => {
            request.signal.throwIfAborted()
            return json([])
        })
        const controller = new AbortController()
        controller.abort()

        const error = await client.GET('/api/v1/vsums', { signal: controller.signal }).then(
            () => undefined,
            (e: unknown) => e,
        )

        expect(error).not.toBeInstanceOf(ApiError)
        expect(error).toMatchObject({ name: 'AbortError' })
    })

    it('throws ApiError with status 0 on a network failure', async () => {
        const networkError = new TypeError('Failed to fetch')
        const client = clientRespondingWith(async () => {
            throw networkError
        })

        const error = await rejectionOf(client.GET('/api/v1/vsums'))

        expect(error).toMatchObject({
            status: 0,
            code: undefined,
            detail: 'Failed to fetch',
            rawText: '',
            message: 'Failed to fetch',
            cause: networkError,
        })
    })
})
