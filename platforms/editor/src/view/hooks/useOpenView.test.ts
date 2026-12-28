import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'
import type { SelectorDto, VsumDto } from '@vitruv-tools/devwebhub-model'
import { useOpenView } from './useOpenView.ts'

const vsumApi = {
    loadMetamodels: vi.fn(),
    loadVsums: vi.fn(),
    loadViewTypes: vi.fn(),
    createSelector: vi.fn(),
    createVsum: vi.fn(),
}

vi.mock('./useVsumApi.ts', () => ({
    useVsumApi: () => vsumApi,
}))

const CACHE_KEY = 'cached-view-config'
const client = {} as ApiClient
const vsum: VsumDto = { id: 'vsum-1', metamodelName: 'mm', name: 'VSUM 1', description: '' }
const otherVsum: VsumDto = { ...vsum, id: 'vsum-2', name: 'VSUM 2' }

function storeCache(value: unknown) {
    localStorage.setItem(CACHE_KEY, typeof value === 'string' ? value : JSON.stringify(value))
}

function renderOpenView(open: boolean, onSubmit = vi.fn()) {
    const hook = renderHook(({ open }) => useOpenView(client, onSubmit, open), {
        initialProps: { open },
    })
    return { ...hook, onSubmit }
}

describe('useOpenView', () => {
    beforeEach(() => {
        localStorage.clear()
        vsumApi.loadMetamodels.mockResolvedValue(['mm'])
        vsumApi.loadVsums.mockResolvedValue([vsum])
        vsumApi.loadViewTypes.mockResolvedValue(['TreeView'])
        vsumApi.createSelector.mockResolvedValue({
            id: 'selector-1',
            selectableObjects: [
                { _id: 'obj-1', eClass: 'Root' },
                { _id: 'obj-2', eClass: 'Entity' },
            ],
        })
    })

    afterEach(() => {
        vi.clearAllMocks()
        localStorage.clear()
    })

    // The shell's VsumPicker loads the VSUM list and the metamodels (spec 007 PR 8.1).
    it('shows the picker immediately and leaves the VSUM list to it when opened without a cache', async () => {
        const { result } = renderOpenView(true)

        expect(result.current.mode).toBe('select')

        await Promise.resolve()
        expect(vsumApi.loadMetamodels).not.toHaveBeenCalled()
        expect(vsumApi.loadVsums).not.toHaveBeenCalled()
    })

    it('loads the view types of the selected VSUM', async () => {
        const { result } = renderOpenView(true)

        await act(() => result.current.selectVsum(vsum))

        expect(result.current.selectedVsum).toEqual(vsum)
        expect(result.current.viewTypes).toEqual(['TreeView'])
        expect(vsumApi.loadViewTypes).toHaveBeenCalledWith('vsum-1')
    })

    // Issue 65: the callers do not wait for a selection, so a rejection would be unhandled.
    it('keeps the VSUM selected without view types when loading them fails', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
        const { result } = renderOpenView(true)
        await act(() => result.current.selectVsum(vsum))
        vsumApi.loadViewTypes.mockRejectedValueOnce(new Error('Server busy'))

        await act(() => result.current.selectVsum(otherVsum))

        expect(result.current.selectedVsum).toEqual(otherVsum)
        expect(result.current.viewTypes).toEqual([])
        consoleError.mockRestore()
    })

    it('keeps the view type selected without objects when creating the selector fails', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
        const { result } = renderOpenView(true)
        await act(() => result.current.selectVsum(vsum))
        vsumApi.createSelector.mockRejectedValueOnce(new Error('Server busy'))

        await act(() => result.current.selectViewType('vsum-1', 'TreeView'))

        expect(result.current.selectedViewType).toBe('TreeView')
        expect(result.current.viewTypes).toEqual(['TreeView'])
        expect(result.current.selectableObjects).toEqual([])
        consoleError.mockRestore()
    })

    it('ignores the view types of a VSUM that is no longer selected', async () => {
        const slow = Promise.withResolvers<string[]>()
        const fast = Promise.withResolvers<string[]>()
        vsumApi.loadViewTypes.mockImplementation((id) =>
            id === 'vsum-1' ? slow.promise : fast.promise,
        )
        const { result } = renderOpenView(true)

        await act(async () => {
            const selections = [
                result.current.selectVsum(vsum),
                result.current.selectVsum(otherVsum),
            ]
            fast.resolve(['OtherView'])
            await selections[1]
            slow.resolve(['TreeView'])
            await selections[0]
        })

        expect(result.current.selectedVsum).toEqual(otherVsum)
        expect(result.current.viewTypes).toEqual(['OtherView'])
    })

    it('does not offer the view types of the previous VSUM while the new ones load', async () => {
        const { result } = renderOpenView(true)
        await act(() => result.current.selectVsum(vsum))
        vsumApi.loadViewTypes.mockReturnValue(new Promise(() => {}))

        act(() => void result.current.selectVsum(otherVsum))

        expect(result.current.viewTypes).toEqual([])
    })

    it('ignores the selector of a view type that is no longer selected', async () => {
        const slow = Promise.withResolvers<SelectorDto>()
        const { result, onSubmit } = renderOpenView(true)
        await act(() => result.current.selectVsum(vsum))
        vsumApi.createSelector.mockReturnValueOnce(slow.promise)

        await act(async () => {
            const slowSelection = result.current.selectViewType('vsum-1', 'SlowView')
            await result.current.selectViewType('vsum-1', 'TreeView')
            slow.resolve({ id: 'slow', selectableObjects: [{ _id: 'obj-3', eClass: 'Slow' }] })
            await slowSelection
        })
        act(() => result.current.openView(['obj-1']))

        expect(onSubmit).toHaveBeenCalledWith(vsum, 'selector-1', ['obj-1'])
    })

    it('stays in loading mode and loads nothing while closed', () => {
        const { result } = renderOpenView(false)

        expect(result.current.mode).toBe('loading')
        expect(vsumApi.loadMetamodels).not.toHaveBeenCalled()
        expect(vsumApi.loadVsums).not.toHaveBeenCalled()
    })

    it('switches to the picker when it is opened later', async () => {
        const { result, rerender } = renderOpenView(false)

        rerender({ open: true })

        expect(result.current.mode).toBe('select')
    })

    it('restores the cached view without showing the picker', async () => {
        storeCache({ vsumId: 'vsum-1', viewType: 'TreeView', selectedObjectsEClasses: ['Entity'] })

        const { result, onSubmit } = renderOpenView(true)

        expect(result.current.mode).toBe('loading')
        await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(vsum, 'selector-1', ['obj-2']))
        expect(result.current.mode).toBe('loading')
        expect(vsumApi.loadMetamodels).not.toHaveBeenCalled()
    })

    it('shows the loading state instead of the old picker when reopened with a cached view', async () => {
        const { result, rerender, onSubmit } = renderOpenView(true)
        expect(result.current.mode).toBe('select')

        rerender({ open: false })
        storeCache({ vsumId: 'vsum-1', viewType: 'TreeView', selectedObjectsEClasses: ['Entity'] })
        rerender({ open: true })

        expect(result.current.mode).toBe('loading')
        await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(vsum, 'selector-1', ['obj-2']))
    })

    it('falls back to the picker and clears the cache when the cached VSUM is gone', async () => {
        storeCache({ vsumId: 'missing', viewType: 'TreeView', selectedObjectsEClasses: [] })

        const { result, onSubmit } = renderOpenView(true)

        await waitFor(() => expect(result.current.mode).toBe('select'))
        expect(onSubmit).not.toHaveBeenCalled()
        expect(localStorage.getItem(CACHE_KEY)).toBeNull()
    })

    it('treats a corrupt cache entry as no cache and clears it', async () => {
        storeCache('{not json')
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

        const { result } = renderOpenView(true)

        expect(result.current.mode).toBe('select')
        await waitFor(() => expect(localStorage.getItem(CACHE_KEY)).toBeNull())
        consoleError.mockRestore()
    })
})
