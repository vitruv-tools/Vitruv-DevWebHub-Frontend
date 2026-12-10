import { afterEach, describe, expect, it, vi } from 'vitest'
import { recordRequests } from './request-recorder.ts'

describe('recordRequests', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('records method, URL, headers and body of fetch(url, init) calls in call order', async () => {
        const requests = recordRequests()

        await fetch('http://localhost:8000/api/v1/views/v1', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'X-Profile-Token': 'p' },
            body: '[{"uri":"a"}]',
        })
        await fetch('http://localhost:8000/api/v1/vsums?owner=me')

        expect(requests).toEqual([
            {
                method: 'PUT',
                url: 'http://localhost:8000/api/v1/views/v1',
                headers: { 'content-type': 'application/json', 'x-profile-token': 'p' },
                body: '[{"uri":"a"}]',
            },
            {
                method: 'GET',
                url: 'http://localhost:8000/api/v1/vsums?owner=me',
                headers: {},
                body: undefined,
            },
        ])
    })

    it('records a Request object like the same call as URL and init', async () => {
        const requests = recordRequests()
        const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }

        await fetch('http://localhost:8000/api/v1/views', init)
        await fetch(new Request('http://localhost:8000/api/v1/views', init))

        expect(requests[1]).toEqual(requests[0])
    })

    it('records the content type that fetch adds to a string body', async () => {
        const requests = recordRequests()

        await fetch('http://localhost:8000/api/v1/x', { method: 'POST', body: 'text' })

        expect(requests[0].headers).toEqual({ 'content-type': 'text/plain;charset=UTF-8' })
    })

    it('answers with 204 by default and with the given responder otherwise', async () => {
        recordRequests()
        expect((await fetch('http://localhost/a')).status).toBe(204)

        recordRequests((request) => Response.json({ path: new URL(request.url).pathname }))
        const response = await fetch('http://localhost/b')

        expect(await response.json()).toEqual({ path: '/b' })
    })
})
