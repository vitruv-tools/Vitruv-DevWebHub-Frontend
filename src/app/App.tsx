import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import {
    AuthCallback,
    AuthProvider,
    ConfirmDialogProvider,
    ErrorBoundary,
    ModelKnowledgeProvider,
    NotFoundPage,
    NotificationProvider,
    RequireAuth,
    ShellLayout,
} from '@vitruv-tools/devwebhub-shell'
import { platforms } from './platforms.ts'

/**
 * Routes (spec 007 FR-005 to FR-007): `/` opens the editor, each platform owns its prefix behind
 * sign-in, which keeps the requested address; Keycloak returns to `/auth/callback` after
 * sign-in (joint 001 FR-026); any other address shows the not-found page.
 */
export function App() {
    return (
        <ErrorBoundary>
            <AuthProvider>
                <ConfirmDialogProvider>
                    <NotificationProvider>
                        <BrowserRouter>
                            <Routes>
                                <Route index element={<Navigate to="/editor" replace />} />
                                <Route path="/auth/callback" element={<AuthCallback />} />
                                <Route
                                    element={
                                        <RequireAuth>
                                            <ModelKnowledgeProvider>
                                                <ShellLayout platforms={platforms} />
                                            </ModelKnowledgeProvider>
                                        </RequireAuth>
                                    }
                                >
                                    {platforms.map((platform) => (
                                        <Route
                                            key={platform.name}
                                            path={`${platform.routePrefix}/*`}
                                            element={platform.element}
                                        />
                                    ))}
                                </Route>
                                <Route path="*" element={<NotFoundPage platforms={platforms} />} />
                            </Routes>
                        </BrowserRouter>
                    </NotificationProvider>
                </ConfirmDialogProvider>
            </AuthProvider>
        </ErrorBoundary>
    )
}
