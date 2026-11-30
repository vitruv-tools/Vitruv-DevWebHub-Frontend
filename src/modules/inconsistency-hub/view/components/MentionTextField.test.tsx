import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { MentionSuggestion } from '../../helpers/mentions.ts'
import { MentionTextField } from './MentionTextField.tsx'

const candidates: MentionSuggestion[] = [{ kind: 'USER', name: 'ada', label: 'Ada Lovelace' }]

function Harness({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial)
    return (
        <>
            <MentionTextField value={value} onChange={setValue} candidates={candidates} />
            <output data-testid="value">{value}</output>
        </>
    )
}

/** Types `@adtest`, then puts the caret back behind `@ad`. */
function typeAndMoveCaretBack(): HTMLTextAreaElement {
    render(<Harness />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: '@adtest', selectionStart: 7, selectionEnd: 7 } })
    box.setSelectionRange(3, 3)
    fireEvent.select(box)
    return box
}

function currentValue(): string | null {
    return screen.getByTestId('value').textContent
}

describe('MentionTextField', () => {
    it('drops the rest of the tag when a suggestion is accepted with Enter', () => {
        const box = typeAndMoveCaretBack()
        expect(screen.getByRole('option', { name: /@ada/ })).toBeTruthy()

        fireEvent.keyDown(box, { key: 'Enter' })

        expect(currentValue()).toBe('@ada ')
    })

    it('drops the rest of the tag when a suggestion is clicked', () => {
        typeAndMoveCaretBack()

        fireEvent.click(screen.getByRole('option', { name: /@ada/ }))

        expect(currentValue()).toBe('@ada ')
    })

    it('keeps the rest of the tag as a separate word when accepted with Tab', () => {
        const box = typeAndMoveCaretBack()

        fireEvent.keyDown(box, { key: 'Tab' })

        expect(currentValue()).toBe('@ada test')
    })

    it('keeps the list open when the text box is clicked to move the caret', async () => {
        const box = typeAndMoveCaretBack()
        expect(screen.queryByRole('listbox')).toBeTruthy()

        // ClickAwayListener attaches its listener after a tick.
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0))
        })
        box.setSelectionRange(2, 2)
        fireEvent.mouseDown(box)
        fireEvent.mouseUp(box)
        fireEvent.click(box)

        expect(screen.queryByRole('listbox')).toBeTruthy()
        fireEvent.keyDown(box, { key: 'Tab' })
        expect(currentValue()).toBe('@ada dtest')
    })

    it('ignores Enter while an IME composition is active', () => {
        const box = typeAndMoveCaretBack()

        fireEvent.keyDown(box, { key: 'Enter', isComposing: true })

        expect(currentValue()).toBe('@adtest')
    })
})
