import { createElement } from 'react'
import { ModelManagerPage } from '@vitruv-tools/devwebhub-editor'
import { HubPlatform } from '@vitruv-tools/devwebhub-hub'
import type { PlatformEntry } from '@vitruv-tools/devwebhub-shell'

/** The platforms of the app, in navigation order (spec 007 FR-005). */
export const platforms: readonly PlatformEntry[] = [
    {
        name: 'editor',
        routePrefix: '/editor',
        navLabel: 'Editor',
        element: createElement(ModelManagerPage),
    },
    {
        name: 'hub',
        routePrefix: '/hub',
        navLabel: 'Inconsistency Hub',
        element: createElement(HubPlatform),
    },
]
