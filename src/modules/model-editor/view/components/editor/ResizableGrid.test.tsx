import { fireEvent, render, screen } from '@testing-library/react'
import { ResizableGrid } from './ResizableGrid.tsx'

// Spec 007 T056: the storage key must survive the move (research R12).
const KEY = 'resizable-grid-v3'

const renderGrid = () =>
    render(
        <ResizableGrid
            cell11={<span>model</span>}
            cell12={<span>metamodel</span>}
            cell21={<span>editor</span>}
            cell22={<span>diagram</span>}
        />,
    )

describe('ResizableGrid', () => {
    beforeEach(() => localStorage.clear())
    afterEach(() => vi.restoreAllMocks())

    it('stores the default sizes under resizable-grid-v3', () => {
        renderGrid()

        expect(screen.getByText('diagram')).toBeTruthy()
        expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
            colWidths: [0.5, 0.5],
            rowHeights: [
                [0.5, 0.5],
                [0.5, 0.5],
            ],
        })
    })

    it('restores stored sizes and stores the column width after a drag', () => {
        localStorage.setItem(
            KEY,
            JSON.stringify({
                colWidths: [0.25, 0.75],
                rowHeights: [
                    [0.5, 0.5],
                    [0.5, 0.5],
                ],
            }),
        )
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
        const { container } = renderGrid()
        const [firstColumn, divider] = Array.from(container.firstElementChild!.children)
        expect((firstColumn as HTMLElement).style.flexGrow).toBe('0.25')

        fireEvent.mouseDown(divider, { clientX: 250 })
        fireEvent.mouseMove(window, { clientX: 350 })
        fireEvent.mouseUp(window)

        expect(JSON.parse(localStorage.getItem(KEY)!).colWidths).toEqual([0.35, 0.65])
    })
})
