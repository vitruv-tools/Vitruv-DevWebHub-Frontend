import {
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type SyntheticEvent,
} from 'react'
import {
    Box,
    Chip,
    ClickAwayListener,
    List,
    ListItemButton,
    ListItemText,
    Paper,
    Popper,
    TextField,
} from '@mui/material'
import {
    applySuggestion,
    findActiveMention,
    suggestMentions,
    type MentionSuggestion,
    type SuggestionMode,
} from '../../helpers/mentions.ts'

type Props = Readonly<{
    value: string
    onChange: (value: string) => void
    /** Users and metamodels that can be tagged. */
    candidates: MentionSuggestion[]
    placeholder?: string
    disabled?: boolean
    minRows?: number
}>

/**
 * A comment box that opens a list of users and metamodels as soon as `@` is typed.
 * Arrow keys move, Escape closes. Enter (or a click) inserts the tag and replaces the rest
 * of the word at the caret; Tab inserts it and keeps the rest. Tags stay plain text;
 * the server reads them when the comment is saved.
 */
export function MentionTextField({
    value,
    onChange,
    candidates,
    placeholder,
    disabled = false,
    minRows = 3,
}: Props) {
    const [caret, setCaret] = useState(0)
    const [highlight, setHighlight] = useState(0)
    const [dismissedStart, setDismissedStart] = useState<number | null>(null)
    const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null)
    const inputRef = useRef<HTMLTextAreaElement | null>(null)
    const pendingCaret = useRef<number | null>(null)
    // Bumped on every accepted suggestion, so the caret is restored even when the
    // text stays the same (accepting `ada` inside `@ada`).
    const [caretRequest, setCaretRequest] = useState(0)
    const listboxId = useId()
    const optionId = (index: number) => `${listboxId}-option-${index}`

    const active = useMemo(() => findActiveMention(value, caret), [value, caret])
    const suggestions = useMemo(() => {
        if (!active || active.start === dismissedStart) {
            return []
        }
        return suggestMentions(active.query, candidates)
    }, [active, dismissedStart, candidates])
    const open = !disabled && suggestions.length > 0
    const selectedIndex = Math.min(highlight, Math.max(suggestions.length - 1, 0))
    const activeOptionId = open ? optionId(selectedIndex) : undefined

    useEffect(() => {
        const position = pendingCaret.current
        if (position !== null && inputRef.current) {
            pendingCaret.current = null
            inputRef.current.setSelectionRange(position, position)
        }
    }, [value, caretRequest])

    // Focus stays in the text box, so keep the highlighted option visible in the list.
    useEffect(() => {
        if (activeOptionId) {
            // scrollIntoView is missing in some test environments (jsdom).
            document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' })
        }
    }, [activeOptionId])

    function trackCaret(event: SyntheticEvent<HTMLTextAreaElement>) {
        setCaret(event.currentTarget.selectionStart ?? 0)
    }

    function choose(suggestion: MentionSuggestion, mode: SuggestionMode = 'replace') {
        if (!active) {
            return
        }
        const next = applySuggestion(value, active, caret, suggestion.name, mode)
        // The browser moves the caret to the end when the value is replaced,
        // so it is put back after the render (see the effect above).
        pendingCaret.current = next.caret
        setCaretRequest((request) => request + 1)
        setCaret(next.caret)
        setHighlight(0)
        onChange(next.text)
        inputRef.current?.focus()
    }

    function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        // While an IME composition is active, Enter and the arrows belong to the IME.
        if (!open || event.nativeEvent.isComposing) {
            return
        }
        if (event.key === 'ArrowDown') {
            event.preventDefault()
            setHighlight((selectedIndex + 1) % suggestions.length)
        } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setHighlight((selectedIndex - 1 + suggestions.length) % suggestions.length)
        } else if (event.key === 'Enter') {
            event.preventDefault()
            choose(suggestions[selectedIndex], 'replace')
        } else if (event.key === 'Tab') {
            event.preventDefault()
            choose(suggestions[selectedIndex], 'insert')
        } else if (event.key === 'Escape') {
            event.preventDefault()
            setDismissedStart(active?.start ?? null)
        }
    }

    return (
        <Box ref={setAnchorEl} sx={{ width: '100%' }}>
            <TextField
                fullWidth
                multiline
                minRows={minRows}
                size="small"
                placeholder={placeholder}
                value={value}
                disabled={disabled}
                inputRef={inputRef}
                onChange={(event) => {
                    setHighlight(0)
                    setDismissedStart(null)
                    setCaret(event.target.selectionStart ?? event.target.value.length)
                    onChange(event.target.value)
                }}
                onKeyDown={handleKeyDown}
                slotProps={{
                    htmlInput: {
                        onSelect: trackCaret,
                        onClick: trackCaret,
                        'aria-autocomplete': 'list',
                        'aria-haspopup': 'listbox',
                        'aria-expanded': open,
                        // Focus stays in the text box, so the highlighted option is announced
                        // through aria-activedescendant.
                        'aria-controls': open ? listboxId : undefined,
                        'aria-activedescendant': activeOptionId,
                    },
                }}
            />
            <Popper
                open={open}
                anchorEl={anchorEl}
                placement="bottom-start"
                style={{ zIndex: 1400, width: anchorEl?.clientWidth, maxWidth: 360 }}
            >
                <ClickAwayListener
                    onClickAway={(event) => {
                        // Clicking in the text box moves the caret; the list follows the caret
                        // instead of closing, so a tag can be completed from the middle.
                        if (anchorEl?.contains(event.target as Node)) {
                            return
                        }
                        setDismissedStart(active?.start ?? null)
                    }}
                >
                    <Paper elevation={6} sx={{ mt: 0.5, maxHeight: 280, overflowY: 'auto' }}>
                        <List
                            id={listboxId}
                            dense
                            disablePadding
                            role="listbox"
                            aria-label="Tag a user or metamodel"
                        >
                            {suggestions.map((suggestion, index) => (
                                <ListItemButton
                                    key={`${suggestion.kind}:${suggestion.name}`}
                                    id={optionId(index)}
                                    role="option"
                                    selected={index === selectedIndex}
                                    aria-selected={index === selectedIndex}
                                    // Keeps focus in the text box so the caret is not lost.
                                    onMouseDown={(event) => event.preventDefault()}
                                    onClick={() => choose(suggestion, 'replace')}
                                >
                                    <ListItemText
                                        primary={`@${suggestion.name}`}
                                        secondary={
                                            suggestion.kind === 'METAMODEL'
                                                ? `${suggestion.label} · everyone who knows this`
                                                : suggestion.label
                                        }
                                        slotProps={{ primary: { sx: { fontWeight: 600 } } }}
                                    />
                                    {suggestion.kind === 'METAMODEL' && (
                                        <Chip
                                            size="small"
                                            variant="outlined"
                                            label="metamodel"
                                            sx={{ ml: 1 }}
                                        />
                                    )}
                                </ListItemButton>
                            ))}
                        </List>
                    </Paper>
                </ClickAwayListener>
            </Popper>
        </Box>
    )
}
