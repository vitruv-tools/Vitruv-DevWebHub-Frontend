import { fireEvent, render, screen } from '@testing-library/react'
import { MenuItem } from '@mui/material'
import { describe, expect, it, vi } from 'vitest'
import { BasicMenu } from './BasicMenu.tsx'

function renderMenu(buttonType: 'button' | 'icon-button', onOuterClick = vi.fn()) {
    const onRename = vi.fn()
    render(
        <div onClick={onOuterClick}>
            <BasicMenu
                buttonType={buttonType}
                buttonContent="Actions"
                items={[
                    <MenuItem key="rename" onClick={onRename}>
                        Rename
                    </MenuItem>,
                ]}
            />
        </div>,
    )
    return { onRename, onOuterClick, button: screen.getByRole('button', { name: 'Actions' }) }
}

describe('BasicMenu', () => {
    it.each(['button', 'icon-button'] as const)('opens on click (%s)', (buttonType) => {
        const { button } = renderMenu(buttonType)
        expect(screen.queryByRole('menuitem', { name: 'Rename' })).toBeNull()

        fireEvent.click(button)

        expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeTruthy()
        expect(button.getAttribute('aria-expanded')).toBe('true')
    })

    it('closes on item click and runs the item action', () => {
        const { button, onRename } = renderMenu('button')
        fireEvent.click(button)

        fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))

        expect(onRename).toHaveBeenCalledOnce()
        expect(button.getAttribute('aria-expanded')).toBeNull()
    })

    it('does not pass the clicks on the button and the items to its parent', () => {
        const { button, onOuterClick } = renderMenu('button')

        fireEvent.click(button)
        fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }))

        expect(onOuterClick).not.toHaveBeenCalled()
    })
})
