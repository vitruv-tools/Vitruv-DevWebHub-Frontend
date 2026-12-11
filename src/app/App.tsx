import { useState } from 'react'
import { ModelManagerPage } from '@vitruv-tools/devwebhub-editor'
import { InconsistencyHubPage } from '@vitruv-tools/devwebhub-hub'
import {
    AuthProvider,
    ConfirmDialogProvider,
    ErrorBoundary,
    ModelKnowledgeProvider,
    NotificationProvider,
    RequireAuth,
} from '@vitruv-tools/devwebhub-shell'

type AppPage = 'editor' | 'hub'

export function App() {
    const [page, setPage] = useState<AppPage>('editor')

    return (
        <ErrorBoundary>
            <AuthProvider>
                <ConfirmDialogProvider>
                    <NotificationProvider>
                        <RequireAuth>
                            <ModelKnowledgeProvider>
                                {page === 'hub' ? (
                                    <InconsistencyHubPage onBack={() => setPage('editor')} />
                                ) : (
                                    <ModelManagerPage onOpenHub={() => setPage('hub')} />
                                )}
                            </ModelKnowledgeProvider>
                        </RequireAuth>
                    </NotificationProvider>
                </ConfirmDialogProvider>
            </AuthProvider>
        </ErrorBoundary>
    )
}
