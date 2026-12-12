import { Route, Routes } from 'react-router'
import { InconsistencyHubPage } from './components/InconsistencyHubPage.tsx'

/**
 * The Hub below its prefix: `items/:id` selects that item (joint 004 FR-019), any other address
 * shows the list. Both are children of one layout route, so the page, with its filters and list,
 * stays mounted while the address changes.
 */
export function HubPlatform() {
    return (
        <Routes>
            <Route element={<InconsistencyHubPage />}>
                <Route path="items/:id" element={null} />
                <Route path="*" element={null} />
            </Route>
        </Routes>
    )
}
