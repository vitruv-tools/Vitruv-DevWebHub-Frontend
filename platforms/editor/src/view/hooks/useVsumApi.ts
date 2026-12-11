import type { SelectorDto, VsumDto } from '@vitruv-tools/devwebhub-model'
import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'

/**
 * Provides a set of functions to interact with the Vitruvius API.
 *
 * @param {ApiClient} client - The generated client used to make API requests.
 * @return {Object} An object containing multiple methods:
 * - `loadMetamodels`: Fetches a list of available metamodels.
 * - `createVsum`: Creates a new visual summary (Vsum) for a given metamodel.
 * - `updateVsumInfo`: Updates the name and description of an existing Vsum.
 * - `deleteVsum`: Deletes a specified Vsum.
 * - `loadVsums`: Loads all existing Vsums of the server.
 * - `loadViewTypes`: Retrieves the view types associated with a given Vsum.
 * - `createSelector`: Creates a selector for a specified view type within a Vsum.
 */
export function useVsumApi(client: ApiClient) {
    async function loadMetamodels() {
        const { data } = await client.GET('/api/v1/metamodels')
        return data as string[]
    }

    async function createVsum(metamodelName: string, name: string, description: string) {
        const { data } = await client.POST('/api/v1/vsums', {
            body: { metamodelName, name, description },
        })
        return data as VsumDto
    }

    async function updateVsumInfo(vsumId: string, name: string, description: string) {
        const { data } = await client.PUT('/api/v1/vsums/{vsumId}', {
            params: { path: { vsumId } },
            body: { name, description },
        })
        return data as VsumDto
    }

    async function deleteVsum(vsumId: string) {
        await client.DELETE('/api/v1/vsums/{vsumId}', { params: { path: { vsumId } } })
    }

    async function loadVsums() {
        const { data } = await client.GET('/api/v1/vsums')
        return data as VsumDto[]
    }

    async function loadViewTypes(vsumId: string) {
        const { data } = await client.GET('/api/v1/vsums/{vsumId}/view-types', {
            params: { path: { vsumId } },
        })
        return data as string[]
    }

    async function createSelector(vsumId: string, viewTypeName: string) {
        const { data } = await client.POST(
            '/api/v1/vsums/{vsumId}/view-types/{viewTypeName}/selectors',
            { params: { path: { vsumId, viewTypeName } } },
        )
        return data as SelectorDto
    }

    return {
        loadMetamodels,
        createVsum,
        updateVsumInfo,
        deleteVsum,
        loadVsums,
        loadViewTypes,
        createSelector,
    }
}
