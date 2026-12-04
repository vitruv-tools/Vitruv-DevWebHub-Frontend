import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BaseFrame } from './BaseFrame.tsx'

describe('BaseFrame', () => {
    it('shows the title and the header widgets above the content', () => {
        render(
            <BaseFrame title="Model" headerWidgets={<button>Close</button>}>
                <p>Content</p>
            </BaseFrame>,
        )

        expect(screen.getByText('Model')).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
        expect(screen.getByRole('separator')).toBeTruthy()
        expect(screen.getByText('Content')).toBeTruthy()
    })

    it('shows only the content without a title, also when header widgets are given', () => {
        render(
            <BaseFrame headerWidgets={<button>Close</button>}>
                <p>Content</p>
            </BaseFrame>,
        )

        expect(screen.getByText('Content')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
        expect(screen.queryByRole('separator')).toBeNull()
    })
})
