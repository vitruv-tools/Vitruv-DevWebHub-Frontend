import type { ApiClient } from '@vitruv-tools/devwebhub-api-client'

/**
 * Provides methods to interact with the View API using the generated client.
 *
 * @param {ApiClient} client - The client instance used to send requests to the View API.
 * @return {object} An object containing methods to manage views: `openView`, `commit`, `update`, and `closeView`.
 *   - `openView(vsumId, selectorId, selectedObjectIds)`:
 *     Opens a new view.
 *   - `commit(viewId, resourceSet)`:
 *     Commits changes to the specified view.
 *   - `update(viewId)`:
 *     Applies updates of the specified view and returns the updated resource set.
 *   - `closeView(viewId)`:
 *     Closes the specified view.
 */
export function useViewApi(client: ApiClient) {
    async function openView(vsumId: string, selectorId: string, selectedObjectIds: string[]) {
        const { data } = await client.POST('/api/v1/views', {
            body: { vsumId, selectorId, selectedObjectIds },
        })
        // The OpenAPI file declares a string; the server sends this object.
        return data as unknown as { id: string; resourceSet: any }
    }

    async function commit(viewId: string, resourceSet: any) {
        await client.PUT('/api/v1/views/{viewId}', {
            params: { path: { viewId } },
            body: resourceSet,
        })
    }

    async function update(viewId: string) {
        const { data } = await client.POST('/api/v1/views/{viewId}/apply-update', {
            params: { path: { viewId } },
        })
        return data as any
    }

    async function closeView(viewId: string) {
        await client.DELETE('/api/v1/views/{viewId}', { params: { path: { viewId } } })
    }

    return { openView, commit, update, closeView }
}
