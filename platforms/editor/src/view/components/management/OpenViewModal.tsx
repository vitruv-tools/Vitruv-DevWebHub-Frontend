import {
    Box,
    Button,
    CircularProgress,
    Divider,
    List,
    ListItemButton,
    styled,
    Typography,
} from '@mui/material'
import React, { useEffect, useRef, useState } from 'react'
import { VsumPicker } from '@vitruv-tools/devwebhub-shell'
import {
    useOnChange,
    ColumnLayout,
    RowLayout,
    BaseFullscreenModal,
} from '@vitruv-tools/devwebhub-ui-common'
import ListItemText from '@mui/material/ListItemText'
import type { SelectableObjectDto, VsumDto } from '@vitruv-tools/devwebhub-model'
import type { VitruviusClient } from '@vitruv-tools/devwebhub-api-client'
import { useOpenView } from '../../hooks/useOpenView.ts'

interface Props {
    open: boolean
    onSubmit: (vsum: VsumDto, selectorId: string, selectedObjectIds: string[]) => void
    client: VitruviusClient
    allowMultipleSelections?: boolean
    topInset?: number
}

/**
 * Opens a view modal with multiple selectable and customizable options such as VSUMs, view types,
 * and selectable objects. The VSUM column is the shell's VsumPicker, which also creates VSUMs.
 *
 * @param {object} props - The properties for the OpenViewModal component.
 * @param {boolean} props.open - Determines whether the modal is open or closed.
 * @param {function} props.onSubmit - Callback function triggered upon submission.
 * @param {object} props.client - The client instance used for handling logic operations.
 * @param {boolean} props.allowMultipleSelections - Indicates whether multiple objects can be selected.
 */
export function OpenViewModal({
    open,
    onSubmit,
    client,
    allowMultipleSelections,
    topInset = 0,
}: Props) {
    const openViewLogic = useOpenView(client, onSubmit, open)

    const [selectedObjectIds, setSelectedObjectIds] = useState<string[]>([])

    const containerRef = useRef<HTMLDivElement>(null)

    useOnChange([openViewLogic.selectableObjects], () => {
        setSelectedObjectIds([])
    })

    useEffect(() => {
        if (containerRef.current) {
            containerRef.current.scrollTo({
                left: containerRef.current.scrollWidth,
                behavior: 'instant',
            })
        }
    }, [openViewLogic.viewTypes, openViewLogic.selectableObjects])

    function handleSelect(selectedObjectId: string) {
        if (allowMultipleSelections) {
            setSelectedObjectIds((prev) => {
                if (prev.includes(selectedObjectId)) {
                    return prev.filter((it) => it !== selectedObjectId)
                } else {
                    return [...prev, selectedObjectId]
                }
            })
        } else {
            openViewLogic.openView([selectedObjectId])
        }
    }

    function renderVsumColumn() {
        return (
            <SelectorColumn>
                <VsumPicker
                    client={client}
                    selectedVsumId={openViewLogic.selectedVsum?.id}
                    onSelect={(vsum) => void openViewLogic.selectVsum(vsum)}
                    allowCreate
                />
            </SelectorColumn>
        )
    }

    function renderViewTypeColumn(vsum: VsumDto) {
        return (
            <SelectorColumn>
                <Typography>View Types</Typography>
                <Divider />
                <List>
                    {openViewLogic.viewTypes.map((viewType) => (
                        <React.Fragment key={viewType}>
                            <ListItemButton
                                selected={viewType === openViewLogic.selectedViewType}
                                onClick={() => openViewLogic.selectViewType(vsum.id, viewType)}
                            >
                                <ListItemText primary={viewType} />
                            </ListItemButton>
                            <Divider />
                        </React.Fragment>
                    ))}
                </List>
            </SelectorColumn>
        )
    }

    function renderSelectableObjectsColumn(selectableObjects: SelectableObjectDto[]) {
        return (
            <SelectorColumn sx={{ border: 'none', flexShrink: 0 }}>
                <Typography>Selectable Objects</Typography>
                <Divider />
                <List>
                    {selectableObjects.map((object) => (
                        <React.Fragment key={object._id}>
                            <ListItemButton
                                selected={selectedObjectIds.includes(object._id)}
                                onClick={() => {
                                    handleSelect(object._id)
                                }}
                            >
                                <ListItemText primary={object.eClass} />
                            </ListItemButton>
                            <Divider />
                        </React.Fragment>
                    ))}
                </List>
                {allowMultipleSelections && (
                    <Button
                        variant="outlined"
                        onClick={() => openViewLogic.openView(selectedObjectIds)}
                        disabled={selectedObjectIds.length === 0}
                    >
                        Open View
                    </Button>
                )}
            </SelectorColumn>
        )
    }

    return (
        <div>
            <BaseFullscreenModal open={open} topInset={topInset}>
                <RowLayout ref={containerRef} sx={{ overflowX: 'auto' }}>
                    {openViewLogic.mode === 'loading' && (
                        <Box
                            sx={{
                                width: '100%',
                                height: '100%',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 1,
                            }}
                        >
                            <CircularProgress />
                            <Typography color="text.secondary">Loading VSUMs…</Typography>
                        </Box>
                    )}
                    {openViewLogic.mode === 'select' && renderVsumColumn()}
                    {openViewLogic.selectedVsum && renderViewTypeColumn(openViewLogic.selectedVsum)}
                    {openViewLogic.selectedVsum &&
                        openViewLogic.selectedViewType &&
                        renderSelectableObjectsColumn(openViewLogic.selectableObjects)}
                </RowLayout>
            </BaseFullscreenModal>
        </div>
    )
}

const SelectorColumn = styled(ColumnLayout)`
    overflow-y: auto;
    width: unset;
    min-width: 250px;
    border-right: 1px solid ${(props) => props.theme.palette.divider};
    padding: ${(props) => props.theme.spacing(1)};
`
