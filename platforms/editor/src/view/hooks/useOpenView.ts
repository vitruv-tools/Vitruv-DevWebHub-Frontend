import type { SelectableObjectDto, SelectorDto, VsumDto } from '@vitruv-tools/devwebhub-model'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'
import { useVsumApi } from './useVsumApi.ts'
import { useViewConfigCache } from './useViewConfigCache.ts'
import { isNil, isNotNil, useOnChange } from '@vitruv-tools/devwebhub-ui-common'

export type OpenViewLogic = {
    mode: 'loading' | 'select'
    selectVsum: (vsum: VsumDto) => Promise<void>
    selectedVsum: VsumDto | undefined
    viewTypes: string[]
    selectedViewType: string | undefined
    selectViewType: (vsumId: string, viewType: string) => Promise<void>
    selectableObjects: SelectableObjectDto[]
    openView: (selectedObjectIds: string[]) => void
    openViewFromCache: () => Promise<void>
}

/**
 * Handles logic for opening and configuring a view, including loading view types and managing cache.
 * The VSUM list and creating a VSUM are the shell's VsumPicker.
 *
 * @param {ApiClient} client - The client instance used for API calls to restore the cached view and load view types. It shows failed requests to the user; this hook only logs them.
 * @param {(vsum: VsumDto, selectorId: string, selectedObjectIds: string[]) => void} onSubmit - Callback executed when a view is opened successfully. Provides the selected vsum, selector ID, and selected object IDs.
 * @return {OpenViewLogic} Returns an object containing the application state and various utility methods for managing the view-opening process.
 */
export function useOpenView(
    client: ApiClient,
    onSubmit: (vsum: VsumDto, selectorId: string, selectedObjectIds: string[]) => void,
    open: boolean,
): OpenViewLogic {
    const vsumApi = useVsumApi(client)
    const viewConfigCache = useViewConfigCache()

    // Without a cached view config there is nothing to restore, so the picker can be shown right away.
    // A corrupt cache entry counts as "no cache"; the bootstrap effect clears it.
    const shouldShowPicker = () => {
        if (!open) {
            return false
        }
        try {
            return isNil(viewConfigCache.load())
        } catch {
            return true
        }
    }
    const [mode, setMode] = useState<'loading' | 'select'>(() =>
        shouldShowPicker() ? 'select' : 'loading',
    )
    // On each opening, show the picker or, while a cached view is restored, the loading state.
    useOnChange([open], () => {
        if (open) {
            setMode(shouldShowPicker() ? 'select' : 'loading')
        }
    })

    const [viewTypes, setViewTypes] = useState<string[]>([])
    const [selector, setSelector] = useState<SelectorDto>()

    const [selectedVsum, setSelectedVsum] = useState<VsumDto>()
    const [selectedViewType, setSelectedViewType] = useState<string>()
    const selectableObjects = useMemo(
        () => selector?.selectableObjects ?? [],
        [selector?.selectableObjects],
    )
    /* ----------------------- Selection ----------------------- */
    // The number of the latest selection: the response to an earlier one is outdated and ignored.
    const latestSelection = useRef(0)

    async function selectVsum(vsum: VsumDto) {
        const selection = ++latestSelection.current
        setSelectedVsum(vsum)
        setViewTypes([])
        setSelectedViewType(undefined)
        setSelector(undefined)

        try {
            const viewTypes = await vsumApi.loadViewTypes(vsum.id)
            if (selection === latestSelection.current) {
                setViewTypes(viewTypes)
            }
        } catch (error) {
            console.error('Failed to load the view types:', error)
        }
    }

    async function selectViewType(vsumId: string, viewType: string) {
        const selection = ++latestSelection.current
        setSelectedViewType(viewType)
        setSelector(undefined)

        try {
            const selector = await vsumApi.createSelector(vsumId, viewType)
            if (selection === latestSelection.current) {
                setSelector(selector)
            }
        } catch (error) {
            console.error('Failed to create the selector:', error)
        }
    }

    function openView(selectedObjectIds: string[]) {
        if (isNil(selectedVsum) || isNil(selectedViewType) || isNil(selector)) {
            return
        }

        const selectedObjectsEClasses = selectedObjectIds
            .map(
                (it) =>
                    selector.selectableObjects.find((selectable) => selectable._id === it)?.eClass,
            )
            .filter(isNotNil)

        if (selectedObjectsEClasses.length !== selectedObjectIds.length) {
            throw new Error('Could not find all selected objects')
        }

        viewConfigCache.store({
            vsumId: selectedVsum.id,
            viewType: selectedViewType,
            selectedObjectsEClasses,
        })

        onSubmit(selectedVsum, selector.id, selectedObjectIds)
        clear()
    }

    /* ----------------------- Cache ----------------------- */

    async function openViewFromCache() {
        try {
            const cache = viewConfigCache.load()
            if (isNil(cache)) {
                setMode('select')
                return
            }

            const vsums = await vsumApi.loadVsums()
            const vsum = vsums.find((it) => it.id === cache.vsumId)
            if (isNil(vsum)) {
                viewConfigCache.clear()
                setMode('select')
                return
            }

            const viewTypes = await vsumApi.loadViewTypes(vsum.id)
            const viewType = viewTypes.find((it) => it === cache.viewType)
            if (isNil(viewType)) {
                viewConfigCache.clear()
                setMode('select')
                return
            }

            const selector = await vsumApi.createSelector(vsum.id, viewType)
            const selectedObjectsIds = cache.selectedObjectsEClasses
                .map((eClass) => selector.selectableObjects.find((it) => it.eClass === eClass)?._id)
                .filter(isNotNil)

            if (selectedObjectsIds.length !== cache.selectedObjectsEClasses.length) {
                viewConfigCache.clear()
                setMode('select')
                return
            }

            onSubmit(vsum, selector.id, selectedObjectsIds)
            clear()
        } catch (error) {
            console.error('Failed to restore cached view:', error)
            viewConfigCache.clear()
            setMode('select')
        }
    }

    /* ----------------------- Clear ----------------------- */

    function clear() {
        setSelectedVsum(undefined)
        setSelectedViewType(undefined)
        setSelector(undefined)
    }

    /* ----------------------- Preparation ----------------------- */
    // An effect event always sees the latest helpers without making the effect re-run on every render.
    const bootstrap = useEffectEvent(async (isCancelled: () => boolean) => {
        try {
            const cache = viewConfigCache.load()
            if (isNotNil(cache)) {
                await openViewFromCache()
            }
        } catch (error) {
            console.error('Failed to open VSUM picker:', error)
            viewConfigCache.clear()
            if (!isCancelled()) {
                setMode('select')
            }
        }
    })

    useEffect(() => {
        if (!open) {
            return
        }

        let cancelled = false
        // bootstrap only updates state after awaiting the API, and the picker mode for the
        // no-cache case is already set during render, so there are no cascading renders here.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void bootstrap(() => cancelled)
        return () => {
            cancelled = true
        }
    }, [open])

    return {
        mode,
        selectVsum,
        selectedVsum,
        viewTypes,
        selectViewType,
        selectedViewType,
        selectableObjects,
        openView,
        openViewFromCache,
    }
}
