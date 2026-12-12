import { Box, Button, Typography } from '@mui/material'
import { Link, useLocation } from 'react-router'
import type { PlatformEntry } from '../platform/platform-entry.ts'

type Props = {
    platforms: readonly PlatformEntry[]
}

/** Shown for an address that belongs to no platform, with links to all platforms. */
export function NotFoundPage({ platforms }: Readonly<Props>) {
    const { pathname } = useLocation()

    return (
        <Box sx={{ m: 'auto', p: 3, textAlign: 'center' }}>
            <Typography component="h1" variant="h5">
                Page not found
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
                Nothing is at {pathname}. Open a platform:
            </Typography>
            <Box component="nav" sx={{ display: 'flex', justifyContent: 'center', gap: 1, mt: 2 }}>
                {platforms.map((platform) => (
                    <Button
                        key={platform.name}
                        component={Link}
                        to={platform.routePrefix}
                        variant="outlined"
                    >
                        {platform.navLabel}
                    </Button>
                ))}
            </Box>
        </Box>
    )
}
