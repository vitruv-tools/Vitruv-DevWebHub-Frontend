import { describe, expect, it } from 'vitest'
import {
    applySuggestion,
    findActiveMention,
    mentionAddresses,
    mentionHint,
    splitByMentions,
    suggestMentions,
    type MentionSuggestion,
} from './mentions.ts'

const candidates: MentionSuggestion[] = [
    { kind: 'USER', name: 'ada', label: 'Ada Lovelace' },
    { kind: 'USER', name: 'grace', label: 'Grace Hopper' },
    { kind: 'USER', name: 'lada', label: 'Lada Niva' },
    { kind: 'METAMODEL', name: 'amalthea', label: 'Amalthea' },
    { kind: 'METAMODEL', name: 'ascet', label: 'Ascet' },
]

describe('findActiveMention', () => {
    it('finds the query before the caret', () => {
        expect(findActiveMention('hello @ad', 9)).toEqual({ start: 6, query: 'ad' })
        expect(findActiveMention('@', 1)).toEqual({ start: 0, query: '' })
        expect(findActiveMention('line one\n@gr there', 12)).toEqual({ start: 9, query: 'gr' })
    })

    it('ignores the text after the caret', () => {
        expect(findActiveMention('hi @ada and more', 6)).toEqual({ start: 3, query: 'ad' })
    })

    it('does not open for emails, finished words or double @', () => {
        expect(findActiveMention('mail me@example', 15)).toBeNull()
        expect(findActiveMention('@ada done', 9)).toBeNull()
        expect(findActiveMention('@@ad', 4)).toBeNull()
        expect(findActiveMention('a.b@ad', 6)).toBeNull()
        expect(findActiveMention('a-@ad', 5)).toBeNull()
        expect(findActiveMention('no tag', 6)).toBeNull()
    })
})

describe('applySuggestion', () => {
    it('replaces the query and puts the caret after the inserted tag', () => {
        const text = 'hi @ad please'
        const active = findActiveMention(text, 6)!
        expect(applySuggestion(text, active, 6, 'ada')).toEqual({
            text: 'hi @ada please',
            caret: 8,
        })
    })

    it('adds a space at the end of the text', () => {
        const active = findActiveMention('hi @g', 5)!
        expect(applySuggestion('hi @g', active, 5, 'grace')).toEqual({
            text: 'hi @grace ',
            caret: 10,
        })
    })

    it('replaces the rest of the tag at the caret on a normal accept', () => {
        const text = 'hi @adtest please'
        const active = findActiveMention(text, 6)!
        expect(applySuggestion(text, active, 6, 'ada', 'replace')).toEqual({
            text: 'hi @ada please',
            caret: 8,
        })
    })

    it('replaces the rest of the tag but keeps punctuation after it', () => {
        const text = 'hi @adtest, please'
        const active = findActiveMention(text, 6)!
        expect(applySuggestion(text, active, 6, 'ada', 'replace')).toEqual({
            text: 'hi @ada , please',
            caret: 8,
        })
    })

    it('replaces the rest of a name joined by punctuation', () => {
        const text = 'hi @a.b now'
        const active = findActiveMention(text, 5)!
        expect(applySuggestion(text, active, 5, 'a.b', 'replace')).toEqual({
            text: 'hi @a.b now',
            caret: 8,
        })
        const dashed = 'hi @jean-luc, there'
        expect(applySuggestion(dashed, findActiveMention(dashed, 6)!, 6, 'jean-luc')).toEqual({
            text: 'hi @jean-luc , there',
            caret: 13,
        })
    })

    it('keeps punctuation that ends the tag', () => {
        const text = 'see @ad. Next'
        const active = findActiveMention(text, 7)!
        expect(applySuggestion(text, active, 7, 'ada', 'replace')).toEqual({
            text: 'see @ada . Next',
            caret: 9,
        })
    })

    it('keeps the rest of the tag as a separate word in insert mode (Tab)', () => {
        const text = 'hi @adtest please'
        const active = findActiveMention(text, 6)!
        expect(applySuggestion(text, active, 6, 'ada', 'insert')).toEqual({
            text: 'hi @ada test please',
            caret: 8,
        })
    })
})

describe('suggestMentions', () => {
    it('lists everything for an empty query', () => {
        expect(suggestMentions('', candidates).map((item) => item.name)).toEqual([
            'ada',
            'grace',
            'lada',
            'amalthea',
            'ascet',
        ])
    })

    it('ranks prefixes before partial matches and matches display names', () => {
        expect(suggestMentions('ad', candidates).map((item) => item.name)).toEqual(['ada', 'lada'])
        expect(suggestMentions('hopper', candidates).map((item) => item.name)).toEqual(['grace'])
        expect(suggestMentions('AM', candidates).map((item) => item.name)).toEqual(['amalthea'])
    })

    it('returns nothing when nothing matches and respects the limit', () => {
        expect(suggestMentions('zzz', candidates)).toEqual([])
        expect(suggestMentions('', candidates, 2)).toHaveLength(2)
    })
})

describe('mentionHint', () => {
    it('uses the display name when it differs from the username', () => {
        expect(
            mentionHint({ kind: 'USER', name: 'ada', label: 'Ada Lovelace', users: ['ada'] }),
        ).toBe('Ada Lovelace')
    })

    it('falls back to the username when there is no separate display name', () => {
        expect(mentionHint({ kind: 'USER', name: 'grace', label: 'grace', users: ['grace'] })).toBe(
            'grace',
        )
    })

    it('lists who a metamodel tag notifies', () => {
        expect(
            mentionHint({
                kind: 'METAMODEL',
                name: 'amalthea',
                label: 'Amalthea',
                users: ['ada', 'grace'],
            }),
        ).toBe('Notifies ada, grace')
        expect(mentionHint({ kind: 'METAMODEL', name: 'ascet', label: 'Ascet', users: [] })).toBe(
            'Ascet (metamodel)',
        )
    })
})

describe('splitByMentions', () => {
    it('marks only the tags the server recognised', () => {
        expect(splitByMentions('Hi @Ada and @nobody, see @ascet.', ['ada', 'ascet'])).toEqual([
            { text: 'Hi ', start: 0 },
            { text: '@Ada', start: 3, mention: 'Ada' },
            { text: ' and @nobody, see ', start: 7 },
            { text: '@ascet', start: 25, mention: 'ascet' },
            { text: '.', start: 31 },
        ])
    })

    it('returns the text unchanged without mentions', () => {
        expect(splitByMentions('plain @text', [])).toEqual([{ text: 'plain @text', start: 0 }])
    })

    it('does not mark emails or longer words', () => {
        expect(splitByMentions('x@ada.com and @adam', ['ada'])).toEqual([
            { text: 'x@ada.com and @adam', start: 0 },
        ])
    })

    it('only marks tags the server reads as tags', () => {
        expect(splitByMentions('@ada @ada.later', ['ada'])).toEqual([
            { text: '@ada', start: 0, mention: 'ada' },
            { text: ' @ada.later', start: 4 },
        ])
        expect(splitByMentions('a.@ada x+@ada y-@ada a%@ada @ada@x', ['ada'])).toEqual([
            { text: 'a.@ada x+@ada y-@ada a%@ada @ada@x', start: 0 },
        ])
        expect(splitByMentions('thanks @ada. And @ada-', ['ada'])).toEqual([
            { text: 'thanks ', start: 0 },
            { text: '@ada', start: 7, mention: 'ada' },
            { text: '. And ', start: 11 },
            { text: '@ada', start: 17, mention: 'ada' },
            { text: '-', start: 21 },
        ])
    })

    it('escapes regex characters in usernames', () => {
        expect(splitByMentions('ping @a.b now', ['a.b'])).toEqual([
            { text: 'ping ', start: 0 },
            { text: '@a.b', start: 5, mention: 'a.b' },
            { text: ' now', start: 9 },
        ])
        expect(splitByMentions('ping @axb now', ['a.b'])).toEqual([
            { text: 'ping @axb now', start: 0 },
        ])
    })
})

describe('mentionAddresses', () => {
    it('matches a directly tagged user, ignoring case', () => {
        expect(
            mentionAddresses({ kind: 'USER', name: 'Ada', label: 'Ada', users: [] }, 'ada'),
        ).toBe(true)
        expect(
            mentionAddresses({ kind: 'USER', name: 'grace', label: 'Grace', users: [] }, 'ada'),
        ).toBe(false)
    })

    it('matches a metamodel tag that notifies the user', () => {
        const mention = {
            kind: 'METAMODEL' as const,
            name: 'ascet',
            label: 'Ascet',
            users: ['grace', 'ada'],
        }
        expect(mentionAddresses(mention, 'ada')).toBe(true)
        expect(mentionAddresses(mention, 'lada')).toBe(false)
    })
})
