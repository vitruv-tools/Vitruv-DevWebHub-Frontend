import { startEnvironment, stopEnvironment } from './environment.ts'

// Playwright runs the returned function as the global teardown, also when tests fail.
export default async function globalSetup(): Promise<() => Promise<void>> {
    const environment = await startEnvironment()
    return () => stopEnvironment(environment)
}
