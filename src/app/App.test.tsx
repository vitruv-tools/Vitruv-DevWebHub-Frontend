import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type FakeUserManager, fakeUser } from '../test-helper/fake-user-manager.ts'
import { recordRequests } from '../test-helper/request-recorder.ts'
import { App } from './App.tsx'

// The shell creates one UserManager; all tests share this fake (research R14).
const oidc = vi.hoisted(() => ({ manager: undefined as unknown as FakeUserManager }))
vi.mock('oidc-client-ts', async () => {
    const { FakeUserManager, fakeOidcClient } = await import('../test-helper/fake-user-manager.ts')
    oidc.manager = new FakeUserManager()
    return {
        ...fakeOidcClient,
        UserManager: function UserManager() {
            return oidc.manager
        },
    }
})

vi.mock('@vitruv-tools/devwebhub-editor', () => ({
    ModelManagerPage: () => <p>Editor platform</p>,
}))
vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

const item = {
    id: 'a1b2',
    title: 'Missing entity',
    vsumId: 'vsum',
    taskId: 'task-a1b2',
    viewId: 'view',
    state: 'RESOLVED',
}

function json(body: unknown) {
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
}

/** Answers the Hub's list and item requests; everything else gets an empty list. */
function stubServer() {
    recordRequests((request) => {
        const path = new URL(request.url).pathname
        if (path.endsWith('/v1/inconsistencies')) return json([item])
        if (path.endsWith(`/v1/inconsistencies/${item.id}`)) return json(item)
        return json([])
    })
}

/** The first render of a platform after sign-in can take seconds in a parallel test run. */
const AFTER_SIGN_IN = { timeout: 10_000 }

function renderAt(address: string) {
    globalThis.history.replaceState(null, '', address)
    return render(<App />)
}

/** A user signed in at Keycloak earlier, kept by oidc-client-ts in localStorage. */
function signIn() {
    oidc.manager.stored = fakeUser()
}

describe('App routes (spec 007 FR-005 to FR-007)', { timeout: 20_000 }, () => {
    beforeEach(() => {
        localStorage.clear()
        stubServer()
        oidc.manager.stored = null
        oidc.manager.signinRedirect.mockClear()
        oidc.manager.signoutRedirect.mockClear()
        oidc.manager.signinRedirectCallback.mockReset()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        localStorage.clear()
    })

    it('redirects / to /editor', async () => {
        signIn()
        renderAt('/')

        expect(await screen.findByText('Editor platform', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/editor')
    })

    it('shows the editor at /editor with the platform navigation, sign-out and Model knowledge', async () => {
        signIn()
        renderAt('/editor')

        expect(await screen.findByText('Editor platform', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Editor' }).getAttribute('href')).toBe('/editor')
        expect(screen.getByRole('link', { name: 'Inconsistency Hub' }).getAttribute('href')).toBe(
            '/hub',
        )
        expect(screen.getByRole('button', { name: 'Model knowledge' })).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    })

    it('shows the Hub list at /hub, reached from the navigation', async () => {
        signIn()
        renderAt('/editor')
        fireEvent.click(
            await screen.findByRole('link', { name: 'Inconsistency Hub' }, AFTER_SIGN_IN),
        )

        expect(await screen.findByText('Missing entity', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/hub')
        expect(screen.queryByText('Missing entity#a1b2')).toBeNull()
        expect(screen.queryByText('Editor platform')).toBeNull()
    })

    it('selects the item at /hub/items/<id>', async () => {
        signIn()
        renderAt(`/hub/items/${item.id}`)

        expect(await screen.findByText('Missing entity#a1b2', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/hub/items/a1b2')
    })

    it('shows the not-found page with links to all platforms at an unknown address', async () => {
        renderAt('/unknown')

        expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Editor' }).getAttribute('href')).toBe('/editor')
        expect(screen.getByRole('link', { name: 'Inconsistency Hub' }).getAttribute('href')).toBe(
            '/hub',
        )
    })

    it('sends a signed-out user at /hub/items/<id> to Keycloak, then shows the item', async () => {
        const { unmount } = renderAt(`/hub/items/${item.id}`)

        await waitFor(() =>
            expect(oidc.manager.signinRedirect).toHaveBeenCalledWith({ state: '/hub/items/a1b2' }),
        )
        expect(screen.queryByText('Missing entity')).toBeNull()
        unmount()

        // Keycloak sends the browser back to the callback route.
        oidc.manager.signinRedirectCallback.mockImplementation(async () => {
            const user = fakeUser({}, { state: '/hub/items/a1b2' })
            oidc.manager.load(user)
            return user
        })
        renderAt('/auth/callback?code=c&state=s')

        expect(await screen.findByText('Missing entity#a1b2', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/hub/items/a1b2')
    })

    it('signs out at Keycloak', async () => {
        signIn()
        renderAt('/hub')
        fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }, AFTER_SIGN_IN))

        await waitFor(() => expect(oidc.manager.signoutRedirect).toHaveBeenCalledOnce())
        expect(oidc.manager.signinRedirect).not.toHaveBeenCalled()
    })
})
