import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordRequests } from '../test-helper/request-recorder.ts'
import { App } from './App.tsx'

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

async function signIn() {
    fireEvent.change(await screen.findByLabelText(/^Username or email/), {
        target: { value: 'demo' },
    })
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'demo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('App routes (spec 007 FR-005 to FR-007)', { timeout: 20_000 }, () => {
    beforeEach(() => {
        localStorage.clear()
        stubServer()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
        localStorage.clear()
    })

    it('redirects / to /editor', async () => {
        renderAt('/')
        await signIn()

        expect(await screen.findByText('Editor platform', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/editor')
    })

    it('shows the editor at /editor with the platform navigation, sign-out and Model knowledge', async () => {
        renderAt('/editor')
        await signIn()

        expect(await screen.findByText('Editor platform', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Editor' }).getAttribute('href')).toBe('/editor')
        expect(screen.getByRole('link', { name: 'Inconsistency Hub' }).getAttribute('href')).toBe(
            '/hub',
        )
        expect(screen.getByRole('button', { name: 'Model knowledge' })).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    })

    it('shows the Hub list at /hub, reached from the navigation', async () => {
        renderAt('/editor')
        await signIn()
        fireEvent.click(
            await screen.findByRole('link', { name: 'Inconsistency Hub' }, AFTER_SIGN_IN),
        )

        expect(await screen.findByText('Missing entity', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/hub')
        expect(screen.queryByText('Missing entity#a1b2')).toBeNull()
        expect(screen.queryByText('Editor platform')).toBeNull()
    })

    it('selects the item at /hub/items/<id>', async () => {
        renderAt(`/hub/items/${item.id}`)
        await signIn()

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

    it('asks a signed-out user at /hub/items/<id> to sign in, then shows the item', async () => {
        renderAt(`/hub/items/${item.id}`)

        expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
        expect(screen.queryByText('Missing entity')).toBeNull()
        await signIn()

        expect(await screen.findByText('Missing entity#a1b2', {}, AFTER_SIGN_IN)).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/hub/items/a1b2')
    })

    it('returns to sign-in on sign-out and keeps the address', async () => {
        renderAt('/hub')
        await signIn()
        fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }, AFTER_SIGN_IN))

        expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
        expect(globalThis.location.pathname).toBe('/hub')
    })
})
