import { useViewConfigCache, type CachedVsum } from './useViewConfigCache.ts'

// Spec 007 T056: the storage key must survive the move (research R12).
const cached: CachedVsum = { vsumId: 'vsum-1', viewType: 'Families', selectedObjectsEClasses: [] }

describe('useViewConfigCache', () => {
    beforeEach(() => localStorage.clear())

    it('stores the view config under cached-view-config', () => {
        useViewConfigCache().store(cached)

        expect(JSON.parse(localStorage.getItem('cached-view-config')!)).toEqual(cached)
    })

    it('loads and clears the stored config', () => {
        localStorage.setItem('cached-view-config', JSON.stringify(cached))
        const cache = useViewConfigCache()

        expect(cache.load()).toEqual(cached)
        cache.clear()
        expect(localStorage.getItem('cached-view-config')).toBeNull()
        expect(cache.load()).toBeUndefined()
    })
})
