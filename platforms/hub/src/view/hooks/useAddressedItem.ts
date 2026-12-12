import { useEffect, useEffectEvent, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useNotify } from '@vitruv-tools/devwebhub-shell'
import { useOnChange } from '@vitruv-tools/devwebhub-ui-common'
import { getOpenInconsistency } from '../../api/inconsistency-api.ts'
import type { InconsistencyListFilter, OpenInconsistency } from '../../types/open-inconsistency.ts'

const HUB_ADDRESS = '/hub'

/** An item address (joint 004 FR-019), shown while the item is selected. */
function itemAddress(id: string): string {
    return `${HUB_ADDRESS}/items/${encodeURIComponent(id)}`
}

/**
 * The item the address asks for, until it is selected or reported unknown: first looked for in
 * the list, then on the server (`lookup`), then in the list of its state (`reload`).
 */
type AddressedItem = { id: string; phase: 'list' | 'lookup' | 'reload' }

type Options = {
    client: Parameters<typeof getOpenInconsistency>[0]
    /** The loaded list of the current filter. */
    items: readonly OpenInconsistency[]
    loading: boolean
    filter: InconsistencyListFilter
    setFilter: (filter: InconsistencyListFilter) => void
    reloadItems: () => void
    selectedId: string | undefined
    select: (item: OpenInconsistency) => void
    clearSelection: () => void
}

/**
 * Keeps the Hub's selection and its address in step (joint 004 FR-019): `/hub/items/<id>` selects
 * that item, loading the list of its state if needed, and reports an unknown item; a selection
 * pushes its address, no selection pushes `/hub`.
 */
export function useAddressedItem({
    client,
    items,
    loading,
    filter,
    setFilter,
    reloadItems,
    selectedId,
    select,
    clearSelection,
}: Readonly<Options>) {
    const notify = useNotify()
    const { id: addressedId } = useParams()
    const navigate = useNavigate()
    const [addressed, setAddressed] = useState<AddressedItem | null>(
        addressedId ? { id: addressedId, phase: 'list' } : null,
    )

    useOnChange([addressedId], () => {
        setAddressed(addressedId ? { id: addressedId, phase: 'list' } : null)
        if (!addressedId) {
            clearSelection()
        }
    })

    const reportUnknownItem = useEffectEvent((id: string) => {
        setAddressed(null)
        notify(`Inconsistency ${id} was not found.`, 'error')
        navigate(HUB_ADDRESS, { replace: true })
    })

    const followAddress = useEffectEvent(() => {
        if (!addressed || addressed.phase === 'lookup') {
            return
        }
        if (addressed.id === selectedId) {
            setAddressed(null)
            return
        }
        if (loading) {
            return
        }
        const item = items.find((candidate) => candidate.id === addressed.id)
        if (item) {
            setAddressed(null)
            select(item)
        } else if (addressed.phase === 'list') {
            setAddressed({ id: addressed.id, phase: 'lookup' })
        } else {
            reportUnknownItem(addressed.id)
        }
    })
    useEffect(() => {
        // The addressed item can be selected only once the list holding it has loaded, and
        // selecting starts the task-status request, so this cannot happen during render.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        followAddress()
    }, [addressed, loading, items])

    // An item the list does not show: load the list of its state (filter or reload).
    const showListOf = useEffectEvent((item: OpenInconsistency) => {
        setAddressed({ id: item.id, phase: 'reload' })
        if (filter === 'ALL' || filter === item.state) {
            reloadItems()
        } else {
            setFilter(item.state)
        }
    })
    const lookupId = addressed?.phase === 'lookup' ? addressed.id : undefined
    useEffect(() => {
        if (!lookupId) {
            return
        }
        let ignore = false
        getOpenInconsistency(client, lookupId).then(
            (item) => {
                if (!ignore) showListOf(item)
            },
            () => {
                if (!ignore) reportUnknownItem(lookupId)
            },
        )
        return () => {
            ignore = true
        }
    }, [client, lookupId])

    const followSelection = useEffectEvent((id: string | undefined) => {
        if (!addressed && id !== addressedId) {
            navigate(id ? itemAddress(id) : HUB_ADDRESS)
        }
    })
    useEffect(() => followSelection(selectedId), [selectedId])
}
