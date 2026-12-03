import { describe, expect, it, vi } from 'vitest'
import type { VitruviusClient } from '../../infra/vitruvius-client.ts'
import type { VsumDto } from '../../types/api-vitruvius-model.ts'
import { useVsumApi } from './useVsumApi.ts'

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    })
}

const serverVsums: VsumDto[] = [
    { id: 'vsum-1', metamodelName: 'Families', name: 'First', description: '' },
    { id: 'vsum-2', metamodelName: 'Persons', name: 'Second', description: 'two' },
]

describe('useVsumApi', () => {
    describe('loadVsums', () => {
        it('returns exactly the VSUMs of the server', async () => {
            const request = vi.fn(async () => jsonResponse(serverVsums))
            const client: VitruviusClient = { request }

            const vsums = await useVsumApi(client).loadVsums()

            expect(vsums).toEqual(serverVsums)
        })

        it('only requests the VSUM list, not the Vitruv-Server bridge', async () => {
            const request = vi.fn(async (path: string) =>
                path === '/v1/vitruv-server'
                    ? jsonResponse({ isAvailable: 'true' })
                    : jsonResponse(serverVsums),
            )
            const client: VitruviusClient = { request }

            const vsums = await useVsumApi(client).loadVsums()

            expect(request).toHaveBeenCalledTimes(1)
            expect(request).toHaveBeenCalledWith('/v1/vsums')
            expect(vsums.map((vsum) => vsum.name)).not.toContain('VitruvServerVsum')
        })
    })
})
