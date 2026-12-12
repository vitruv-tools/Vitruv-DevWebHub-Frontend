import type { ReactNode } from 'react'

/** One platform as the shell mounts it (spec 007 FR-005, data model "Platform entry"). */
export type PlatformEntry = {
    /** `editor`, `hub`, … */
    name: string
    /** Address prefix without a trailing slash, such as `/editor`; the platform owns all below it. */
    routePrefix: string
    /** Label in the shell navigation. */
    navLabel: string
    /** The platform's root component, which defines its sub-routes. */
    element: ReactNode
}
