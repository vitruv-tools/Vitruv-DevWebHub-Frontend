// Starts and stops the throwaway environment of the end-to-end tests: a Postgres container whose
// data lives in memory, the backend jar with its own storage folder, and the Vite dev server.
// Every run starts from an empty database; teardown removes the container and the folder.
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createServer, type ViteDevServer } from 'vite'

export const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT ?? 5199)

const LABEL = 'vitruv-devwebhub-e2e'
const TEMP_PREFIX = 'vitruv-devwebhub-e2e-'
const POSTGRES_IMAGE = process.env.E2E_POSTGRES_IMAGE ?? 'postgres:17.7-alpine'
const POSTGRES_PASSWORD = 'e2e'
const DATABASE = 'vitruvius-server'
const FRONTEND_ROOT = path.resolve(import.meta.dirname, '..')
const BACKEND_DIR = path.resolve(
    process.env.E2E_BACKEND_DIR ?? path.join(FRONTEND_ROOT, '..', 'Vitruv-DevWebHub-Backend'),
)

export type Environment = {
    containerName: string
    tempDir: string
    backend: ChildProcess
    frontend: ViteDevServer
}

export async function startEnvironment(): Promise<Environment> {
    removeLeftovers()
    const java = javaExecutable()
    const jar = backendJar()
    const providers = path.join(BACKEND_DIR, 'remote', 'src', 'test', 'resources', 'vsum-providers')
    if (!fs.existsSync(providers)) throw new Error(`VSUM providers not found: ${providers}`)

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), TEMP_PREFIX))
    const containerName = `${LABEL}-${Date.now()}`
    let backend: ChildProcess | undefined
    try {
        const databasePort = startPostgres(containerName)
        await waitFor('Postgres', 60_000, () => postgresReady(containerName))

        const backendPort = await freePort()
        backend = startBackend(java, jar, providers, tempDir, databasePort, backendPort)
        const started = backend
        await waitFor('the backend', 180_000, async () => {
            if (started.exitCode !== null) {
                throw new Error(`backend exited with ${started.exitCode}; see ${tempDir}`)
            }
            return httpOk(`http://127.0.0.1:${backendPort}/api/v1/vsums`)
        })

        const frontend = await startFrontend(backendPort)
        return { containerName, tempDir, backend, frontend }
    } catch (error) {
        backend?.kill()
        removeContainer(containerName)
        fs.rmSync(tempDir, { recursive: true, force: true })
        throw error
    }
}

export async function stopEnvironment(environment: Environment): Promise<void> {
    await environment.frontend.close()
    environment.backend.kill()
    removeContainer(environment.containerName)
    // Keep the backend log next to the Playwright results (uploaded by CI on failure).
    const results = path.join(FRONTEND_ROOT, 'e2e-results')
    fs.mkdirSync(results, { recursive: true })
    fs.copyFileSync(
        path.join(environment.tempDir, 'backend.log'),
        path.join(results, 'backend.log'),
    )
    // The backend may hold files open for a moment after it was killed (Windows).
    fs.rmSync(environment.tempDir, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 500,
    })
}

function javaExecutable(): string {
    const javaHome = process.env.E2E_JAVA_HOME ?? process.env.JAVA_HOME
    const java = javaHome ? path.join(javaHome, 'bin', 'java') : 'java'
    // java -version prints to stderr.
    const { stderr } = spawnSync(java, ['-version'], { encoding: 'utf8' })
    const major = Number(/version "(\d+)/.exec(stderr ?? '')?.[1] ?? 0)
    if (major < 21) {
        throw new Error(
            `The backend needs Java 21 or later; ${java} is ${major || 'unknown'}. Set E2E_JAVA_HOME.`,
        )
    }
    return java
}

function backendJar(): string {
    const target = path.join(BACKEND_DIR, 'remote', 'target')
    const jar = fs.existsSync(target)
        ? fs
              .readdirSync(target)
              .find((file) => /^tools\.vitruv\.devWebHub\.backend\.remote-.*\.jar$/.test(file))
        : undefined
    if (!jar) {
        throw new Error(
            `No backend jar in ${target}. Build it with "./mvnw -DskipTests package" in ${BACKEND_DIR}, or set E2E_BACKEND_DIR.`,
        )
    }
    return path.join(target, jar)
}

function startPostgres(containerName: string): number {
    execFileSync('docker', [
        'run',
        '--detach',
        '--rm',
        '--name',
        containerName,
        '--label',
        LABEL,
        '--env',
        'POSTGRES_USER=postgres',
        '--env',
        `POSTGRES_PASSWORD=${POSTGRES_PASSWORD}`,
        '--env',
        `POSTGRES_DB=${DATABASE}`,
        '--tmpfs',
        '/var/lib/postgresql/data',
        '--publish',
        '127.0.0.1::5432',
        POSTGRES_IMAGE,
    ])
    const mapping = execFileSync('docker', ['port', containerName, '5432/tcp'], {
        encoding: 'utf8',
    })
    return Number(/:(\d+)\s*$/m.exec(mapping)?.[1])
}

function postgresReady(containerName: string): boolean {
    try {
        // TCP only: the image's init server listens on the socket alone, so this waits for the real one.
        execFileSync(
            'docker',
            [
                'exec',
                containerName,
                'pg_isready',
                '-h',
                '127.0.0.1',
                '-U',
                'postgres',
                '-d',
                DATABASE,
            ],
            { stdio: 'ignore' },
        )
        return true
    } catch {
        return false
    }
}

function startBackend(
    java: string,
    jar: string,
    providers: string,
    tempDir: string,
    databasePort: number,
    backendPort: number,
): ChildProcess {
    const log = fs.openSync(path.join(tempDir, 'backend.log'), 'a')
    const backend = spawn(
        java,
        [
            '-jar',
            jar,
            `--server.port=${backendPort}`,
            `--spring.datasource.url=jdbc:postgresql://127.0.0.1:${databasePort}/${DATABASE}`,
            '--spring.datasource.username=postgres',
            `--spring.datasource.password=${POSTGRES_PASSWORD}`,
            `--app.vsums.vsum-providers-dir=${providers}`,
            `--app.vsums.vsum-storage-dir=${path.join(tempDir, 'vsum-storage')}`,
            `--logging.file.name=${path.join(tempDir, 'backend-file.log')}`,
        ],
        { cwd: tempDir, stdio: ['ignore', log, log] },
    )
    fs.writeFileSync(path.join(tempDir, 'backend.pid'), String(backend.pid))
    return backend
}

async function startFrontend(backendPort: number): Promise<ViteDevServer> {
    // A relative base URL keeps the browser on one origin; the proxy forwards /api to the backend.
    process.env.VITE_VITRUVIUS_SERVER_BASE_URL = '/api'
    const server = await createServer({
        root: FRONTEND_ROOT,
        configFile: path.join(FRONTEND_ROOT, 'vite.config.ts'),
        logLevel: 'warn',
        server: {
            port: FRONTEND_PORT,
            strictPort: true,
            // No file watching: the test needs no hot reload, and CI checks out the backend
            // inside this directory.
            watch: null,
            proxy: {
                '/api': {
                    target: `http://127.0.0.1:${backendPort}`,
                    // The backend's CORS rule allows port 5173 only; a request without an Origin
                    // header is not a CORS request.
                    configure: (proxy) => {
                        proxy.on('proxyReq', (request) => request.removeHeader('origin'))
                    },
                },
            },
        },
    })
    await server.listen()
    return server
}

// Removes what an aborted earlier run left behind: containers, backend processes, folders.
function removeLeftovers(): void {
    const containers = execFileSync(
        'docker',
        ['ps', '--all', '--quiet', '--filter', `label=${LABEL}`],
        {
            encoding: 'utf8',
        },
    )
        .split(/\s+/)
        .filter(Boolean)
    if (containers.length > 0)
        execFileSync('docker', ['rm', '--force', ...containers], { stdio: 'ignore' })

    for (const entry of fs.readdirSync(os.tmpdir())) {
        if (!entry.startsWith(TEMP_PREFIX)) continue
        const dir = path.join(os.tmpdir(), entry)
        const pidFile = path.join(dir, 'backend.pid')
        if (fs.existsSync(pidFile)) {
            try {
                process.kill(Number(fs.readFileSync(pidFile, 'utf8')))
            } catch {
                // Already gone.
            }
        }
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
    }
}

function removeContainer(containerName: string): void {
    try {
        execFileSync('docker', ['rm', '--force', containerName], { stdio: 'ignore' })
    } catch {
        // Already gone.
    }
}

async function httpOk(url: string): Promise<boolean> {
    try {
        return (await fetch(url)).ok
    } catch {
        return false
    }
}

async function waitFor(
    what: string,
    timeoutMs: number,
    ready: () => boolean | Promise<boolean>,
): Promise<void> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
        if (await ready()) return
        await new Promise((resolve) => setTimeout(resolve, 500))
    }
    throw new Error(`Timed out after ${timeoutMs / 1000} s waiting for ${what}`)
}

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const server = net.createServer()
        server.unref()
        server.on('error', reject)
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address() as net.AddressInfo
            server.close(() => resolve(port))
        })
    })
}
