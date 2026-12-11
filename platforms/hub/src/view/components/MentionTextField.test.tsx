import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MentionSuggestion } from '../../helpers/mentions.ts'
import { MentionTextField } from './MentionTextField.tsx'

const candidates: MentionSuggestion[] = [
    { kind: 'USER', name: 'ada', label: 'Ada Lovelace' },
    { kind: 'USER', name: 'adam', label: 'Adam Smith' },
    { kind: 'METAMODEL', name: 'ascet', label: 'Ascet' },
]

function Harness({ initial = '' }: Readonly<{ initial?: string }>) {
    const [value, setValue] = useState(initial)
    return (
        <>
            <button type="button">outside</button>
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
    // jsdom has no scrollIntoView, so a mock is installed for every test and removed after.
    const scrollIntoView = vi.fn()
    beforeEach(() => {
        scrollIntoView.mockClear()
        Object.defineProperty(Element.prototype, 'scrollIntoView', {
            value: scrollIntoView,
            configurable: true,
            writable: true,
        })
    })
    afterEach(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    })

    it('moves the caret after the tag when accepting leaves the text unchanged', () => {
        render(<Harness initial="@ada x" />)
        const box = screen.getByRole('textbox') as HTMLTextAreaElement
        box.setSelectionRange(4, 4)
        fireEvent.select(box)

        fireEvent.keyDown(box, { key: 'Enter' })

        expect(currentValue()).toBe('@ada x')
        expect(box.selectionStart).toBe(5)

        // The restored caret must not be applied again on the next edit.
        box.setSelectionRange(0, 0)
        fireEvent.select(box)
        fireEvent.change(box, { target: { value: 'H@ada x', selectionStart: 1, selectionEnd: 1 } })
        expect(box.selectionStart).toBe(1)
    })

    it('scrolls the highlighted option into view', () => {
        render(<Harness />)
        const box = screen.getByRole('textbox')
        fireEvent.change(box, { target: { value: '@a', selectionStart: 2, selectionEnd: 2 } })
        scrollIntoView.mockClear()

        fireEvent.keyDown(box, { key: 'ArrowUp' })

        const options = screen.getAllByRole('option')
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
        expect(scrollIntoView.mock.contexts.at(-1)).toBe(options.at(-1))
    })

    it('drops the rest of the tag when a suggestion is accepted with Enter', () => {
        const box = typeAndMoveCaretBack()
        expect(screen.getByRole('option', { name: /Ada Lovelace/ })).toBeTruthy()

        fireEvent.keyDown(box, { key: 'Enter' })

        expect(currentValue()).toBe('@ada ')
    })

    it('drops the rest of the tag when a suggestion is clicked', () => {
        typeAndMoveCaretBack()

        fireEvent.click(screen.getByRole('option', { name: /Ada Lovelace/ }))

        expect(currentValue()).toBe('@ada ')
    })

    it('keeps the rest of the tag as a separate word when accepted with Tab', () => {
        const box = typeAndMoveCaretBack()

        fireEvent.keyDown(box, { key: 'Tab' })

        expect(currentValue()).toBe('@ada test')
    })

    it('keeps the list open when the text box is clicked to move the caret', async () => {
        const box = typeAndMoveCaretBack()
        expect(screen.getByRole('listbox')).toBeTruthy()

        // ClickAwayListener attaches its listener after a tick.
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0))
        })
        box.setSelectionRange(2, 2)
        fireEvent.mouseDown(box)
        fireEvent.mouseUp(box)
        fireEvent.click(box)

        expect(screen.getByRole('listbox')).toBeTruthy()
        fireEvent.keyDown(box, { key: 'Tab' })
        expect(currentValue()).toBe('@ada dtest')
    })

    it('ignores Enter while an IME composition is active', () => {
        const box = typeAndMoveCaretBack()

        fireEvent.keyDown(box, { key: 'Enter', isComposing: true })

        expect(currentValue()).toBe('@adtest')
    })

    it('moves the highlight with the arrow keys and announces it', () => {
        render(<Harness />)
        const box = screen.getByRole('textbox')
        fireEvent.change(box, { target: { value: '@a', selectionStart: 2, selectionEnd: 2 } })
        const options = screen.getAllByRole('option')
        expect(options).toHaveLength(3)
        expect(box.getAttribute('aria-activedescendant')).toBe(options[0].id)
        expect(box.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)

        fireEvent.keyDown(box, { key: 'ArrowDown' })
        expect(box.getAttribute('aria-activedescendant')).toBe(options[1].id)
        fireEvent.keyDown(box, { key: 'ArrowUp' })
        fireEvent.keyDown(box, { key: 'ArrowUp' })
        expect(box.getAttribute('aria-activedescendant')).toBe(options[2].id)

        fireEvent.keyDown(box, { key: 'Enter' })
        expect(currentValue()).toBe('@ascet ')
        expect(box.getAttribute('aria-activedescendant')).toBeNull()
    })

    it('closes the list with Escape until the text changes', () => {
        render(<Harness />)
        const box = screen.getByRole('textbox')
        fireEvent.change(box, { target: { value: '@a', selectionStart: 2, selectionEnd: 2 } })

        fireEvent.keyDown(box, { key: 'Escape' })
        expect(screen.queryByRole('listbox')).toBeNull()
        fireEvent.keyDown(box, { key: 'Enter' })
        expect(currentValue()).toBe('@a')

        fireEvent.change(box, { target: { value: '@ad', selectionStart: 3, selectionEnd: 3 } })
        expect(screen.getByRole('listbox')).toBeTruthy()
    })

    it('closes the list when clicking outside the text box', async () => {
        render(<Harness />)
        const box = screen.getByRole('textbox')
        fireEvent.change(box, { target: { value: '@a', selectionStart: 2, selectionEnd: 2 } })
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0))
        })

        const outside = screen.getByRole('button', { name: 'outside' })
        fireEvent.mouseDown(outside)
        fireEvent.mouseUp(outside)
        fireEvent.click(outside)

        expect(screen.queryByRole('listbox')).toBeNull()
    })

    it('does not open the list after an @ inside a word', () => {
        render(<Harness />)
        const box = screen.getByRole('textbox')
        fireEvent.change(box, { target: { value: 'mail@a', selectionStart: 6, selectionEnd: 6 } })

        expect(screen.queryByRole('listbox')).toBeNull()
    })
})
