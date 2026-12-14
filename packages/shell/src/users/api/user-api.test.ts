import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordRequests } from '../../../../../src/test-helper/request-recorder.ts'
import {
    getUserProfile,
    listKnowledgeMetamodels,
    listUsers,
    persistProfileToken,
    syncUserSession,
    updateUserMetamodels,
} from './user-api.ts'
import { tokenStorage } from '../../auth/utils/token-storage.ts'

const API = 'http://localhost:8000/api'

const profile = {
    id: '1',
    username: 'ada',
    displayName: 'Ada',
    email: 'ada@example.com',
    metamodels: [],
    profileToken: 'issued-token',
}

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    })

const jsonHeaders = { 'content-type': 'application/json' }
const withToken = { ...jsonHeaders, 'x-profile-token': 'stored-token' }

describe('user-api', () => {
    beforeEach(() => {
        localStorage.clear()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        localStorage.clear()
    })

    // Spec 007 T093: these requests stay the same when the shell switches to the generated client.
    describe('sends the same requests', () => {
        it('syncUserSession with a stored profile token', async () => {
            tokenStorage.setProfileToken('ada', 'stored-token')
            const requests = recordRequests(() => json(profile))

            await syncUserSession({ username: 'ada', name: 'Ada', email: 'ada@example.com' })

            expect(requests).toEqual([
                {
                    method: 'POST',
                    url: `${API}/v1/users/session`,
                    headers: withToken,
                    body: '{"username":"ada","displayName":"Ada","email":"ada@example.com"}',
                },
            ])
        })

        it('syncUserSession without a token, name or email', async () => {
            const requests = recordRequests(() => json(profile))

            await syncUserSession({ username: 'ada' })

            expect(requests).toEqual([
                {
                    method: 'POST',
                    url: `${API}/v1/users/session`,
                    headers: jsonHeaders,
                    body: '{"username":"ada","displayName":"ada","email":null}',
                },
            ])
        })

        it('getUserProfile with a stored profile token and an encoded username', async () => {
            tokenStorage.setProfileToken('ada lovelace', 'stored-token')
            const requests = recordRequests(() => json(profile))

            await getUserProfile('ada lovelace')

            expect(requests).toEqual([
                {
                    method: 'GET',
                    url: `${API}/v1/users/ada%20lovelace`,
                    headers: withToken,
                    body: undefined,
                },
            ])
        })

        it('getUserProfile without a token', async () => {
            const requests = recordRequests(() => json(profile))

            await getUserProfile('ada')

            expect(requests).toEqual([
                {
                    method: 'GET',
                    url: `${API}/v1/users/ada`,
                    headers: jsonHeaders,
                    body: undefined,
                },
            ])
        })

        it('listUsers without a query and without the profile token', async () => {
            tokenStorage.setProfileToken('ada', 'stored-token')
            const requests = recordRequests(() => json([]))

            await listUsers()

            expect(requests).toEqual([
                { method: 'GET', url: `${API}/v1/users`, headers: jsonHeaders, body: undefined },
            ])
        })

        it('listKnowledgeMetamodels', async () => {
            const requests = recordRequests(() => json([]))

            await listKnowledgeMetamodels()

            expect(requests).toEqual([
                {
                    method: 'GET',
                    url: `${API}/v1/users/knowledge-metamodels`,
                    headers: jsonHeaders,
                    body: undefined,
                },
            ])
        })

        it('updateUserMetamodels with a stored profile token', async () => {
            tokenStorage.setProfileToken('ada', 'stored-token')
            const requests = recordRequests(() => json(profile))

            await updateUserMetamodels('ada', ['uml', 'java'])

            expect(requests).toEqual([
                {
                    method: 'PUT',
                    url: `${API}/v1/users/ada/metamodels`,
                    headers: withToken,
                    body: '{"metamodels":["uml","java"]}',
                },
            ])
        })
    })

    describe('returns the parsed body', () => {
        it.each<[string, () => Promise<unknown>, unknown]>([
            ['syncUserSession', () => syncUserSession({ username: 'ada' }), profile],
            ['getUserProfile', () => getUserProfile('ada'), profile],
            ['listUsers', () => listUsers(), [{ id: '1', username: 'ada', displayName: 'Ada' }]],
            [
                'listKnowledgeMetamodels',
                () => listKnowledgeMetamodels(),
                [{ name: 'uml', label: 'UML' }],
            ],
            ['updateUserMetamodels', () => updateUserMetamodels('ada', ['uml']), profile],
        ])('%s', async (_name, call, body) => {
            recordRequests(() => json(body))

            await expect(call()).resolves.toEqual(body)
        })
    })

    describe('forwards the AbortSignal', () => {
        it.each<[string, (signal: AbortSignal) => Promise<unknown>]>([
            ['syncUserSession', (signal) => syncUserSession({ username: 'ada' }, signal)],
            ['listUsers', (signal) => listUsers(signal)],
            ['listKnowledgeMetamodels', (signal) => listKnowledgeMetamodels(signal)],
        ])('%s', async (_name, call) => {
            const controller = new AbortController()
            const signals: AbortSignal[] = []
            recordRequests((request) => {
                signals.push(request.signal)
                return json([])
            })

            await call(controller.signal)
            expect(signals.map((signal) => signal.aborted)).toEqual([false])
            controller.abort()
            expect(signals.map((signal) => signal.aborted)).toEqual([true])
        })

        it('rejects with the AbortError of an aborted request', async () => {
            const controller = new AbortController()
            controller.abort()
            vi.stubGlobal(
                'fetch',
                vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError')),
            )

            await expect(listKnowledgeMetamodels(controller.signal)).rejects.toMatchObject({
                name: 'AbortError',
            })
        })
    })

    describe('rejects a failed request', () => {
        it('with the response text', async () => {
            recordRequests(() => new Response('Profile token is required', { status: 403 }))

            await expect(updateUserMetamodels('ada', [])).rejects.toThrow(
                'Profile token is required',
            )
        })

        it('with the status when the response has no body', async () => {
            recordRequests(() => new Response(null, { status: 500 }))

            // ApiError's message; the hand-written code said "Request failed (500)".
            await expect(listKnowledgeMetamodels()).rejects.toMatchObject({
                name: 'ApiError',
                status: 500,
                message: 'HTTP 500',
            })
        })

        it('with the message of a network failure', async () => {
            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

            await expect(listUsers()).rejects.toThrow('Failed to fetch')
        })
    })

    describe('profile token', () => {
        it('is not persisted when the request resolves', async () => {
            recordRequests(() => json(profile))

            const result = await syncUserSession({ username: 'ada', name: 'Ada' })

            expect(result.profileToken).toBe('issued-token')
            expect(tokenStorage.getProfileToken('ada')).toBeNull()
        })

        it('is persisted only when the caller asks', () => {
            persistProfileToken(profile)
            expect(tokenStorage.getProfileToken('ada')).toBe('issued-token')
        })
    })
})
