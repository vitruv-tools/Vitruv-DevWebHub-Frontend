import { Alert, Box, Button, CircularProgress } from '@mui/material'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../../context/useAuth.ts'

type Props = {
    children: ReactNode
}

/** Full-page box for the loading indicator and messages of the sign-in. */
export function AuthStatus({ children }: Readonly<Props>) {
    return (
        <Box
            sx={{
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                justifyContent: 'center',
                alignItems: 'center',
                bgcolor: 'background.default',
            }}
        >
            {children}
        </Box>
    )
}

/**
 * Renders children only when signed in; otherwise redirects to Keycloak's sign-in page, which
 * returns to the current address (spec 007 FR-006, joint 001 FR-026).
 */
export function RequireAuth({ children }: Readonly<Props>) {
    const { isAuthenticated, isLoading, signedOutInOtherTab, signIn } = useAuth()
    const { pathname, search, hash } = useLocation()
    const [error, setError] = useState<string | null>(null)
    const started = useRef(false)

    const redirect = (returnTo: string) => {
        started.current = true
        setError(null)
        signIn(returnTo).catch((reason: unknown) => {
            setError(reason instanceof Error ? reason.message : String(reason))
        })
    }
    const mustSignIn = !isLoading && !isAuthenticated && !signedOutInOtherTab

    useEffect(() => {
        if (mustSignIn && !started.current) redirect(pathname + search + hash)
    })

    if (isAuthenticated && !isLoading) {
        return <>{children}</>
    }
    const message = error
        ? {
              severity: 'error' as const,
              text: `Sign-in is not available: ${error}`,
              action: 'Try again',
          }
        : signedOutInOtherTab && {
              severity: 'info' as const,
              text: 'You were signed out in another tab.',
              action: 'Sign in again',
          }
    if (!message) {
        return (
            <AuthStatus>
                <CircularProgress />
            </AuthStatus>
        )
    }
    return (
        <AuthStatus>
            <Alert severity={message.severity}>{message.text}</Alert>
            <Button variant="contained" onClick={() => redirect(pathname + search + hash)}>
                {message.action}
            </Button>
        </AuthStatus>
    )
}
