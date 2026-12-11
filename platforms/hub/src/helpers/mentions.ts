import type { MentionKind } from '../types/open-inconsistency.ts'

export type MentionSuggestion = {
    kind: MentionKind
    /** Inserted after the @. */
    name: string
    label: string
}

/** The `@query` being typed at the caret. `start` is the index of the @. */
export type ActiveMention = {
    start: number
    query: string
}

export type BodySegment = {
    text: string
    /** Where this part starts in the body; unique, so usable as a React key. */
    start: number
    /** Set when this part of the text is a tag the server recognised. */
    mention?: string
}

export type MentionHint = {
    kind: MentionKind
    name: string
    label: string
    users: string[]
}

/**
 * Extra text shown next to a tag: a user's display name, or who a
 * metamodel tag notifies. Always a non-empty string so the UI never
 * depends on hover alone.
 */
export function mentionHint(mention: MentionHint): string {
    if (mention.kind === 'METAMODEL') {
        if (mention.users.length > 0) {
            return `Notifies ${mention.users.join(', ')}`
        }
        return `${mention.label} (metamodel)`
    }
    if (mention.label && mention.label.toLowerCase() !== mention.name.toLowerCase()) {
        return mention.label
    }
    return mention.name
}

// The tag rules below match the server's (MentionService.BEFORE_TAG / AFTER_TAG), so the
// UI only treats text as a tag when the server does.
/** Letters, digits and `_`, in any script. */
const WORD_CLASS = String.raw`\p{L}\p{N}_`
/**
 * What may not come right before the @ of a tag: word characters, another @ and what can
 * appear in an e-mail's local part, so `a@b`, `a.b@c` and `@@name` are not tags.
 */
const NOT_BEFORE_TAG_CLASS = `${WORD_CLASS}@.+%-`

const WORD_CHAR = new RegExp(`[${WORD_CLASS}]`, 'u')
/** Characters that can join the parts of a name, as in `ada.lovelace` or `jean-luc`. */
const JOINER_CHAR = /[.+-]/
const NOT_BEFORE_TAG = new RegExp(`[${NOT_BEFORE_TAG_CLASS}]`, 'u')

function isWordChar(char: string | undefined): boolean {
    return char !== undefined && char !== '' && WORD_CHAR.test(char)
}

/** The first index at or after `from` whose character does not pass `test`. */
function skipWhile(text: string, from: number, test: (char: string) => boolean): number {
    let index = from
    while (index < text.length && test(text[index])) {
        index += 1
    }
    return index
}

const isJoinerChar = (char: string) => JOINER_CHAR.test(char)

/**
 * Where the tag continuing at `from` ends: word characters, plus `.`, `+` or `-` when
 * a word character follows them. Punctuation at the end (`@ada.`) is not part of the tag.
 */
function tagEnd(text: string, from: number): number {
    let end = skipWhile(text, from, isWordChar)
    let next = skipWhile(text, end, isJoinerChar)
    while (next > end && isWordChar(text[next])) {
        end = skipWhile(text, next, isWordChar)
        next = skipWhile(text, end, isJoinerChar)
    }
    return end
}

/**
 * Finds the `@query` the caret is in, or null. The @ must start a word, so
 * an email address like `a@b` or `a.b@c` doesn't open the list.
 */
export function findActiveMention(text: string, caret: number): ActiveMention | null {
    caret = Math.min(caret, text.length)
    let index = caret - 1
    while (index >= 0) {
        const char = text[index]
        if (char === '@') {
            const before = text[index - 1]
            if (before !== undefined && NOT_BEFORE_TAG.test(before)) {
                return null
            }
            return { start: index, query: text.slice(index + 1, caret) }
        }
        if (/\s/.test(char)) {
            return null
        }
        index -= 1
    }
    return null
}

/**
 * How a suggestion treats the rest of the tag after the caret, like IntelliJ completion:
 * - `replace` (Enter, click): the rest of the tag is dropped, so `@ad|test` becomes `@ada`.
 * - `insert` (Tab): the rest is kept as a separate word, so `@ad|test` becomes `@ada test`.
 */
export type SuggestionMode = 'replace' | 'insert'

/**
 * Replaces the `@query` with `@name` and a space (unless a space follows already).
 * In `replace` mode the rest of the tag after the caret is dropped as well, including
 * name parts joined by `.`, `+` or `-` (`@a|.b` becomes `@a.b`); punctuation that ends
 * the tag and the following text are kept.
 * Returns the new text and the caret position after the inserted tag.
 */
export function applySuggestion(
    text: string,
    active: ActiveMention,
    caret: number,
    name: string,
    mode: SuggestionMode = 'replace',
): { text: string; caret: number } {
    let end = Math.min(caret, text.length)
    if (mode === 'replace') {
        end = tagEnd(text, end)
    }
    const rest = text.slice(end)
    const needsSpace = rest === '' || !/^\s/.test(rest)
    const inserted = needsSpace ? `@${name} ` : `@${name}`
    const next = text.slice(0, active.start) + inserted + rest
    return { text: next, caret: active.start + inserted.length + (needsSpace ? 0 : 1) }
}

/**
 * Whether a tag reaches `username`: the user is tagged directly, or a tagged metamodel
 * notifies them.
 */
export function mentionAddresses(mention: MentionHint, username: string): boolean {
    const key = username.toLowerCase()
    if (mention.kind === 'USER' && mention.name.toLowerCase() === key) {
        return true
    }
    return mention.users.some((user) => user.toLowerCase() === key)
}

/**
 * Users and metamodels matching the query, best first: names that start with
 * the query, then names that contain it. Matches username, display name and
 * metamodel label. An empty query lists everything.
 */
export function suggestMentions(
    query: string,
    candidates: MentionSuggestion[],
    limit = 8,
): MentionSuggestion[] {
    const needle = query.trim().toLowerCase()
    const scored: { suggestion: MentionSuggestion; rank: number; order: number }[] = []
    candidates.forEach((suggestion, order) => {
        const name = suggestion.name.toLowerCase()
        const label = suggestion.label.toLowerCase()
        let rank: number | null = null
        if (needle === '') {
            rank = 0
        } else if (name.startsWith(needle)) {
            rank = 0
        } else if (
            label.startsWith(needle) ||
            label.split(/\s+/).some((part) => part.startsWith(needle))
        ) {
            rank = 1
        } else if (name.includes(needle) || label.includes(needle)) {
            rank = 2
        }
        if (rank !== null) {
            scored.push({ suggestion, rank, order })
        }
    })
    scored.sort((a, b) => a.rank - b.rank || a.order - b.order)
    return scored.slice(0, limit).map((entry) => entry.suggestion)
}

function escapeRegExp(value: string): string {
    return value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
}

/**
 * Splits a comment into plain parts and tags so tags can be highlighted.
 * `names` come from the server's mentions, so only real tags are marked.
 */
export function splitByMentions(body: string, names: string[]): BodySegment[] {
    const unique = [...new Set(names.filter((name) => name.trim() !== ''))]
    if (unique.length === 0 || !body.includes('@')) {
        return [{ text: body, start: 0 }]
    }
    unique.sort((a, b) => b.length - a.length)
    // Matches `@name` for any of the known names, case-insensitively, with the server's guards:
    // - `(?<![NOT_BEFORE_TAG_CLASS])` the @ must not follow a word or e-mail character.
    // - `@(name1|name2|...)` the names, escaped and longest first so `@adam` is not
    //   cut short to `@ada`. The matched name is captured in group 1.
    // - `(?![WORD_CLASS@])` the name must end there, so `@adam` is not `@ada` followed by `m`.
    // - `(?![.+-]+[WORD_CLASS])` nor continue as a longer name, so `@ada.later` is not `@ada`.
    // The `u` flag enables the Unicode classes (\p{L} letters, \p{N} digits).
    const alternatives = unique.map(escapeRegExp).join('|')
    const pattern = new RegExp(
        `(?<![${NOT_BEFORE_TAG_CLASS}])@(${alternatives})(?![${WORD_CLASS}@])(?![.+-]+[${WORD_CLASS}])`,
        'giu',
    )
    const segments: BodySegment[] = []
    let last = 0
    for (const match of body.matchAll(pattern)) {
        const start = match.index ?? 0
        if (start > last) {
            segments.push({ text: body.slice(last, start), start: last })
        }
        segments.push({ text: match[0], start, mention: match[1] })
        last = start + match[0].length
    }
    if (last < body.length) {
        segments.push({ text: body.slice(last), start: last })
    }
    return segments
}
