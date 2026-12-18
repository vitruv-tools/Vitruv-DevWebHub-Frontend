import { Alert, Button, CircularProgress } from '@mui/material'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../../context/useAuth.ts'
import { AuthStatus } from './RequireAuth.tsx'

/**
 * The route Keycloak returns to after sign-in (`/auth/callback`): redeems the authorization code
 * and continues to the address the user requested, removing the code from the address.
 */
export function AuthCallback() {
    const { completeSignIn, signIn } = useAuth()
    const navigate = useNavigate()
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        completeSignIn().then(
            (address) => navigate(address, { replace: true }),
            (reason: unknown) => {
                console.error('Sign-in callback failed:', reason)
                setError(reason instanceof Error ? reason.message : String(reason))
            },
        )
    }, [completeSignIn, navigate])

    return (
        <AuthStatus>
            {error ? (
                <>
                    <Alert severity="error">Sign-in failed: {error}</Alert>
                    <Button variant="contained" onClick={() => void signIn('/')}>
                        Sign in again
                    </Button>
                </>
            ) : (
                <CircularProgress />
            )}
        </AuthStatus>
    )
}
