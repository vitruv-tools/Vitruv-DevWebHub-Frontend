import { Button, Divider, List, ListItemButton, ListItemText, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import React, { useEffect, useEffectEvent, useState } from 'react'
import type { VitruviusClient } from '@vitruv-tools/devwebhub-api-client'
import type { VsumDto } from '@vitruv-tools/devwebhub-model'
import { CreateVsumModal } from './CreateVsumModal.tsx'

interface Props {
    /** Server calls; the generated client replaces it with spec 007 PR 6.4. */
    client: VitruviusClient
    selectedVsumId: string | undefined
    onSelect: (vsum: VsumDto) => void
    /** Shows the create button and loads the metamodels for the create dialog. */
    allowCreate?: boolean
}

/**
 * The server's VSUMs as a selectable list, with a dialog to create a VSUM (spec 007 FR-008).
 * Renders the content of a column; the caller provides the column. Loads the list when it is
 * mounted and holds no state shared across platforms (decision 51): the caller owns the
 * selection. A created VSUM is selected through `onSelect`.
 */
export function VsumPicker({
    client,
    selectedVsumId,
    onSelect,
    allowCreate = false,
}: Readonly<Props>) {
    const [metamodels, setMetamodels] = useState<string[]>([])
    const [vsums, setVsums] = useState<VsumDto[]>([])
    const [isCreating, setIsCreating] = useState(false)

    async function loadMetamodels() {
        const response = await client.request('/v1/metamodels')
        const metamodels: string[] = await response.json()
        setMetamodels(metamodels)
    }

    async function loadVsums() {
        const response = await client.request('/v1/vsums')
        const vsums: VsumDto[] = await response.json()
        setVsums(vsums)
        return vsums
    }

    async function createVsum(metamodelName: string, name: string, description: string) {
        const response = await client.request('/v1/vsums', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ metamodelName, name, description }),
        })
        const vsum: VsumDto = await response.json()

        const vsums = await loadVsums()
        onSelect(vsums.find((it) => it.id === vsum.id) ?? vsum)
    }

    // An effect event always sees the latest props without making the effect re-run.
    const load = useEffectEvent(async (isCancelled: () => boolean) => {
        try {
            if (allowCreate) {
                await loadMetamodels()
            }
            if (isCancelled()) {
                return
            }
            await loadVsums()
        } catch (error) {
            console.error('Failed to open VSUM picker:', error)
            if (!isCancelled()) {
                try {
                    if (allowCreate) {
                        await loadMetamodels()
                    }
                    await loadVsums()
                } catch {
                    // keep the list with whatever loaded
                }
            }
        }
    })

    useEffect(() => {
        let cancelled = false
        // load only updates state after awaiting the server, so there are no cascading renders.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load(() => cancelled)
        return () => {
            cancelled = true
        }
    }, [])

    return (
        <>
            <Typography>VSUMs</Typography>
            <Divider />
            <List>
                {vsums.map((vsum) => (
                    <React.Fragment key={vsum.id}>
                        <ListItemButton
                            selected={vsum.id === selectedVsumId}
                            onClick={() => onSelect(vsum)}
                        >
                            <ListItemText primary={vsum.name} />
                        </ListItemButton>
                        <Divider />
                    </React.Fragment>
                ))}
            </List>
            {allowCreate && (
                <>
                    <Button variant="outlined" onClick={() => setIsCreating(true)}>
                        <AddIcon />
                    </Button>
                    <CreateVsumModal
                        open={isCreating}
                        onSubmit={(metamodel, name, description) => {
                            void createVsum(metamodel, name, description)
                            setIsCreating(false)
                        }}
                        onCancel={() => setIsCreating(false)}
                        metamodels={metamodels}
                    />
                </>
            )}
        </>
    )
}
