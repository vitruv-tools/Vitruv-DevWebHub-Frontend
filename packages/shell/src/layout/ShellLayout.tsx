import { Box, Button, Chip } from '@mui/material'
import { NavLink, Outlet, useMatch } from 'react-router'
import { useAuth } from '../auth/context/useAuth.ts'
import { useModelKnowledge } from '../users/context/useModelKnowledge.ts'
import type { PlatformEntry } from '../platform/platform-entry.ts'

type Props = {
    platforms: readonly PlatformEntry[]
}

function PlatformLink({ platform }: Readonly<{ platform: PlatformEntry }>) {
    const active = useMatch(`${platform.routePrefix}/*`) !== null
    return (
        <Button
            component={NavLink}
            to={platform.routePrefix}
            size="small"
            variant={active ? 'contained' : 'outlined'}
            disableElevation
            sx={{
                minWidth: 64,
                fontWeight: 600,
                letterSpacing: 0.4,
                textTransform: 'none',
                borderRadius: 1,
            }}
        >
            {platform.navLabel}
        </Button>
    )
}

/**
 * The top bar for all platforms (navigation, user, "Model knowledge", sign-out; joint 001 FR-007,
 * FR-013; joint 004 FR-001) above the platform of the current address.
 */
export function ShellLayout({ platforms }: Readonly<Props>) {
    const { user, signOut } = useAuth()
    const { openSettings } = useModelKnowledge()

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%' }}>
            <Box
                component="header"
                sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 0.5, pt: 0.5 }}
            >
                <Box component="nav" sx={{ display: 'flex', gap: 1, flex: 1 }}>
                    {platforms.map((platform) => (
                        <PlatformLink key={platform.name} platform={platform} />
                    ))}
                </Box>
                {user && (
                    <Chip size="small" label={user.name || user.username || user.email || 'User'} />
                )}
                <Button size="small" onClick={openSettings}>
                    Model knowledge
                </Button>
                <Button
                    size="small"
                    onClick={() => {
                        void signOut()
                    }}
                >
                    Sign out
                </Button>
            </Box>
            <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                <Outlet />
            </Box>
        </Box>
    )
}
