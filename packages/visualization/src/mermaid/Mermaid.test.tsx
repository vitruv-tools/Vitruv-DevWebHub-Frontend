import { render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import mermaid from 'mermaid'
import svgPanZoom from 'svg-pan-zoom'
import { createTheme, ThemeProvider } from '@mui/material'
import {
    type Property,
    type StructuredResource,
    structuredToModelGraph,
} from '@vitruv-tools/devwebhub-model'
import { ModelGraphToMermaidConverter } from './model-graph-to-mermaid-converter.ts'
import { Mermaid } from './Mermaid.tsx'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))
vi.mock('svg-pan-zoom', () => ({ default: vi.fn() }))

type Info = StructuredResource['attributes'][0]['info']

function resource(id: string, name: string): StructuredResource {
    const nameAttribute: Property<string> = {
        value: name,
        info: { name: 'name', type: { name: 'EString' } } as unknown as Info,
    }
    return {
        id,
        parentId: undefined,
        type: { name: 'Entity' } as unknown as StructuredResource['type'],
        attributes: [nameAttribute],
        simpleReferences: [],
        containmentReferences: [],
        resourceSetInfo: undefined,
        propertiesWithErrors: [],
    }
}

/** The editor's props: the graph of the resource, starting from it. */
function graphOf(res: StructuredResource) {
    return { graph: structuredToModelGraph([res]), startIds: [res.id] }
}

const panZoom = { getZoom: vi.fn(), getPan: vi.fn(), destroy: vi.fn(), zoom: vi.fn(), pan: vi.fn() }

function renderSvg(id: string) {
    vi.mocked(mermaid.render).mockResolvedValue({
        svg: `<svg id="${id}" viewBox="0 0 10 10"></svg>`,
        diagramType: 'classDiagram',
    })
    vi.mocked(svgPanZoom).mockReturnValue(panZoom as unknown as SvgPanZoom.Instance)
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Mermaid', () => {
    it("renders the converter's source and makes the diagram pannable", async () => {
        const customer = resource('cust', 'Customer')
        renderSvg('rendered')

        const { container, unmount } = render(<Mermaid {...graphOf(customer)} />)

        await waitFor(() => expect(container.querySelector('svg#rendered')).not.toBeNull())
        expect(mermaid.initialize).toHaveBeenCalledWith(
            expect.objectContaining({ securityLevel: 'strict', theme: 'default' }),
        )
        const source = vi.mocked(mermaid.render).mock.calls[0][1]
        expect(source).toContain('"Customer : Entity"')
        expect(source).toBe(
            new ModelGraphToMermaidConverter().convert(structuredToModelGraph([customer]), [
                'cust',
            ]),
        )
        expect(svgPanZoom).toHaveBeenCalledWith(
            container.querySelector('svg'),
            expect.objectContaining({ zoomEnabled: true, panEnabled: true }),
        )

        unmount()
        expect(panZoom.destroy).toHaveBeenCalled()
    })

    it('keeps zoom and pan when the resource changes', async () => {
        renderSvg('first')
        panZoom.getZoom.mockReturnValue(2)
        panZoom.getPan.mockReturnValue({ x: 5, y: 6 })
        const { container, rerender } = render(
            <Mermaid {...graphOf(resource('cust', 'Customer'))} />,
        )
        await waitFor(() => expect(container.querySelector('svg#first')).not.toBeNull())
        expect(panZoom.zoom).not.toHaveBeenCalled()

        renderSvg('second')
        rerender(<Mermaid {...graphOf(resource('cust', 'Client'))} />)

        await waitFor(() => expect(container.querySelector('svg#second')).not.toBeNull())
        expect(panZoom.destroy).toHaveBeenCalledTimes(1)
        expect(panZoom.zoom).toHaveBeenCalledWith(2)
        expect(panZoom.pan).toHaveBeenCalledWith({ x: 5, y: 6 })
    })

    it('uses the dark Mermaid theme in dark mode', async () => {
        renderSvg('dark')

        const { container } = render(
            <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
                <Mermaid {...graphOf(resource('cust', 'Customer'))} />
            </ThemeProvider>,
        )

        await waitFor(() => expect(container.querySelector('svg#dark')).not.toBeNull())
        expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: 'dark' }))
    })

    it('shows the source and the error when rendering fails', async () => {
        vi.mocked(mermaid.render).mockRejectedValue(new Error('Parse error on line 2'))

        const { container } = render(<Mermaid {...graphOf(resource('cust', '<b>Customer</b>'))} />)

        await waitFor(() => expect(container.querySelector('pre')).not.toBeNull())
        const text = container.querySelector('pre')?.textContent ?? ''
        expect(text).toContain('classDiagram')
        expect(text).toContain('⚠️ Parse error on line 2')
        // The label is shown as text, not as markup.
        expect(text).toContain('<b>Customer</b>')
        expect(container.querySelector('b')).toBeNull()
        expect(svgPanZoom).not.toHaveBeenCalled()
    })
})
