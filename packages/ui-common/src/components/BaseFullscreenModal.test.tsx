import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BaseFullscreenModal } from './BaseFullscreenModal.tsx'

describe('BaseFullscreenModal', () => {
    it('shows its content only while open', () => {
        const { rerender } = render(
            <BaseFullscreenModal open={false}>
                <p>Content</p>
            </BaseFullscreenModal>,
        )
        expect(screen.queryByText('Content')).toBeNull()

        rerender(
            <BaseFullscreenModal open>
                <p>Content</p>
            </BaseFullscreenModal>,
        )
        expect(screen.getByText('Content')).toBeTruthy()
    })

    it('asks to close on Escape', () => {
        const onClose = vi.fn()
        render(
            <BaseFullscreenModal open onClose={onClose}>
                <p>Content</p>
            </BaseFullscreenModal>,
        )

        fireEvent.keyDown(screen.getByText('Content'), { key: 'Escape' })

        expect(onClose).toHaveBeenCalledOnce()
    })

    it.each([
        [0, '0px', '100%'],
        [48, '48px', 'calc(100% - 48px)'],
    ])('leaves %i px at the top free', (topInset, top, height) => {
        render(
            <BaseFullscreenModal open topInset={topInset}>
                <p>Content</p>
            </BaseFullscreenModal>,
        )

        const modal = screen.getByRole('presentation')
        expect(getComputedStyle(modal).top).toBe(top)
        expect(getComputedStyle(modal).height).toBe(height)
    })
})
