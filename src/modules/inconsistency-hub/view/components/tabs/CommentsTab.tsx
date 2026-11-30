import type { VitruviusClient } from '../../../../model-editor/infra/vitruvius-client.ts'
import {
    addInconsistencyComment,
    listInconsistencyComments,
} from '../../../api/inconsistency-api.ts'
import type { CommentMention, InconsistencyComment } from '../../../types/open-inconsistency.ts'
import {
    mentionHint,
    mentionAddresses,
    splitByMentions,
    type MentionSuggestion,
} from '../../../helpers/mentions.ts'
import { listUsers, type KnowledgeMetamodel } from '../../../../users/api/user-api.ts'
import { MentionTextField } from '../MentionTextField.tsx'
import { useMemo, useState } from 'react'
import { useAsyncData } from '../../../../../common/hooks/useAsyncData.ts'
import { useOnChange } from '../../../../../common/hooks/useOnChange.ts'
import { Avatar, Box, Button, Stack, Tooltip, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'

type Props = Readonly<{
    client: VitruviusClient
    inconsistencyId: string
    authorLabel: string
    /** Username of the signed-in user; tags that reach them are highlighted. */
    currentUsername?: string
    /** Metamodels that can be tagged. */
    metamodels?: KnowledgeMetamodel[]
    /** When set, shows + choice next to the comment compose box (OPEN inconsistencies). */
    canChoose?: boolean
    choosingDisabled?: boolean
    onChoose?: () => void
}>

function initialOf(name: string): string {
    return (name.trim().charAt(0) || '?').toUpperCase()
}

const NO_COMMENTS: InconsistencyComment[] = []
const NO_METAMODELS: KnowledgeMetamodel[] = []
const NO_USERS: Awaited<ReturnType<typeof listUsers>> = []

function resolveMention(
    token: string,
    mentions: CommentMention[] | undefined,
    candidates: MentionSuggestion[],
): CommentMention | undefined {
    const key = token.toLowerCase()
    const stored = mentions?.find((item) => item.name.toLowerCase() === key)
    if (stored) {
        return stored
    }
    const candidate = candidates.find((item) => item.name.toLowerCase() === key)
    if (!candidate) {
        return undefined
    }
    return {
        kind: candidate.kind,
        name: candidate.name,
        label: candidate.label,
        users: [],
    }
}

/** Whether one of the comment's tags reaches the signed-in user. */
function commentAddresses(
    comment: InconsistencyComment,
    candidates: MentionSuggestion[],
    username: string | undefined,
): boolean {
    if (!username) {
        return false
    }
    const names =
        comment.mentions?.map((mention) => mention.name) ?? candidates.map((item) => item.name)
    return splitByMentions(comment.body, names).some((segment) => {
        if (!segment.mention) {
            return false
        }
        const mention = resolveMention(segment.mention, comment.mentions, candidates)
        return mention !== undefined && mentionAddresses(mention, username)
    })
}

/** The comment text with the tags the server recognised highlighted. */
function CommentBody({
    comment,
    candidates,
    currentUsername,
}: Readonly<{
    comment: InconsistencyComment
    candidates: MentionSuggestion[]
    currentUsername?: string
}>) {
    // Without mention metadata (older server), fall back to the names we know. An explicit
    // empty list means the server recognised no tags, so nothing is highlighted.
    const names =
        comment.mentions?.map((mention) => mention.name) ?? candidates.map((item) => item.name)
    const segments = splitByMentions(comment.body, names)
    return (
        <Typography sx={{ whiteSpace: 'pre-wrap', mt: 0.5 }}>
            {segments.map((segment) => {
                if (!segment.mention) {
                    return <span key={segment.start}>{segment.text}</span>
                }
                const mention = resolveMention(segment.mention, comment.mentions, candidates)
                const hint = mention ? mentionHint(mention) : segment.mention
                const isMe =
                    mention !== undefined &&
                    currentUsername !== undefined &&
                    mentionAddresses(mention, currentUsername)
                return (
                    <Tooltip
                        key={segment.start}
                        title={isMe ? `${hint} · You are tagged` : hint}
                        arrow
                        enterDelay={200}
                        slotProps={{ popper: { sx: { zIndex: 2000 } } }}
                    >
                        <Box
                            component="span"
                            tabIndex={0}
                            data-mention-me={isMe ? 'true' : undefined}
                            sx={
                                isMe
                                    ? {
                                          color: 'warning.dark',
                                          fontWeight: 700,
                                          bgcolor: (theme) =>
                                              alpha(theme.palette.warning.main, 0.2),
                                          boxShadow: (theme) =>
                                              `inset 0 -2px 0 ${theme.palette.warning.main}`,
                                          borderRadius: 0.5,
                                          px: 0.25,
                                          cursor: 'help',
                                      }
                                    : {
                                          color: 'primary.main',
                                          fontWeight: 600,
                                          bgcolor: 'action.hover',
                                          borderRadius: 0.5,
                                          px: 0.25,
                                          cursor: 'help',
                                      }
                            }
                        >
                            {segment.text}
                            <Box
                                component="span"
                                sx={{
                                    fontWeight: 400,
                                    color: 'text.secondary',
                                    fontSize: '0.85em',
                                    ml: 0.5,
                                }}
                            >
                                ({hint})
                            </Box>
                        </Box>
                    </Tooltip>
                )
            })}
        </Typography>
    )
}

export function CommentsTab({
    client,
    inconsistencyId,
    authorLabel,
    currentUsername,
    metamodels = NO_METAMODELS,
    canChoose = false,
    choosingDisabled = false,
    onChoose,
}: Props) {
    const {
        data: comments,
        loading,
        error: loadError,
        reload,
    } = useAsyncData(
        () => listInconsistencyComments(client, inconsistencyId),
        [client, inconsistencyId],
        NO_COMMENTS,
    )
    const { data: users } = useAsyncData(() => listUsers(), [], NO_USERS, {
        // Tagging still works by typing the name; only the list is missing.
        onError: (message) => console.error('Could not load users for tagging:', message),
    })
    const [draft, setDraft] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [submitError, setSubmitError] = useState<string | null>(null)
    const error = submitError ?? loadError

    const candidates = useMemo<MentionSuggestion[]>(
        () => [
            ...users.map((user) => ({
                kind: 'USER' as const,
                name: user.username,
                label: user.displayName || user.username,
            })),
            ...metamodels.map((metamodel) => ({
                kind: 'METAMODEL' as const,
                name: metamodel.name,
                label: metamodel.label,
            })),
        ],
        [users, metamodels],
    )

    useOnChange([client, inconsistencyId], () => {
        setSubmitError(null)
    })

    async function handleSubmit() {
        if (!draft.trim()) {
            return
        }
        setSubmitting(true)
        setSubmitError(null)
        try {
            await addInconsistencyComment(client, inconsistencyId, {
                author: authorLabel,
                body: draft.trim(),
            })
            setDraft('')
            reload()
        } catch (err) {
            setSubmitError(err instanceof Error ? err.message : String(err))
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {loading && <Typography color="text.secondary">Loading comments…</Typography>}
            {error && <Typography color="error">{error}</Typography>}
            {!loading && comments.length === 0 && null}
            <Stack spacing={1.5}>
                {comments.map((comment) => {
                    const addressesMe = commentAddresses(comment, candidates, currentUsername)
                    return (
                        <Box
                            key={comment.id}
                            data-addresses-me={addressesMe ? 'true' : undefined}
                            sx={{
                                display: 'flex',
                                gap: 1.25,
                                border: 1,
                                borderColor: addressesMe ? 'warning.main' : 'divider',
                                borderLeftWidth: addressesMe ? 4 : 1,
                                borderRadius: 1.5,
                                p: 1.5,
                            }}
                        >
                            <Avatar
                                sx={{
                                    width: 32,
                                    height: 32,
                                    fontSize: 14,
                                    bgcolor: 'primary.main',
                                }}
                            >
                                {initialOf(comment.author)}
                            </Avatar>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography variant="subtitle2">
                                    {comment.author}
                                    {comment.createdAt && (
                                        <Typography
                                            component="span"
                                            variant="caption"
                                            color="text.secondary"
                                            sx={{ ml: 1 }}
                                        >
                                            {new Date(comment.createdAt).toLocaleString()}
                                        </Typography>
                                    )}
                                </Typography>
                                <CommentBody
                                    comment={comment}
                                    candidates={candidates}
                                    currentUsername={currentUsername}
                                />
                            </Box>
                        </Box>
                    )
                })}
            </Stack>

            <Box
                sx={{
                    display: 'flex',
                    gap: 1.25,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1.5,
                    p: 1.5,
                }}
            >
                <Avatar sx={{ width: 32, height: 32, fontSize: 14 }}>
                    {initialOf(authorLabel)}
                </Avatar>
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <MentionTextField
                        placeholder="Leave a comment. Type @ to tag a user or metamodel"
                        value={draft}
                        onChange={setDraft}
                        candidates={candidates}
                        disabled={submitting}
                    />
                    <Box
                        sx={{
                            display: 'flex',
                            justifyContent: 'flex-end',
                            alignItems: 'center',
                            gap: 1,
                        }}
                    >
                        {canChoose && onChoose && (
                            <Button
                                variant="contained"
                                size="small"
                                disabled={choosingDisabled}
                                onClick={onChoose}
                                sx={{ textTransform: 'none', fontWeight: 600 }}
                            >
                                + choice
                            </Button>
                        )}
                        <Button
                            variant="contained"
                            size="small"
                            disabled={submitting || !draft.trim()}
                            onClick={() => {
                                void handleSubmit()
                            }}
                            sx={{ textTransform: 'none', fontWeight: 600 }}
                        >
                            Comment
                        </Button>
                    </Box>
                </Box>
            </Box>
        </Box>
    )
}
