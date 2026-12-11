// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkCopy, COPY_FILE, headerLine, readCommit, syncCopy } from './api-sync.mjs'

// Spec 007 research R6: the copy of the backend's OpenAPI file names the backend commit on line 1.
const COMMIT = '494bd174c8bdcbecb2c5617f666522b8c3568ad2'
const RAW = `https://raw.githubusercontent.com/vitruv-tools/Vitruv-DevWebHub-Backend/${COMMIT}/VitruviusServer-openapi.yaml`
const SOURCE = 'openapi: "3.1.0"\npaths:\n  /api/v1/vsums:\n    get: {}\n'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

let root: string
const copyPath = () => path.join(root, COPY_FILE)
const writeCopy = (text: string) => {
    fs.mkdirSync(path.dirname(copyPath()), { recursive: true })
    fs.writeFileSync(copyPath(), text)
}

const COMPARE = `https://api.github.com/repos/vitruv-tools/Vitruv-DevWebHub-Backend/compare/${COMMIT}...develop?per_page=1`

/**
 * Serves the backend file at COMMIT, resolves the branch develop to COMMIT and compares COMMIT
 * with develop (`status` says where develop stands relative to COMMIT).
 */
const backend = (source = SOURCE, status = 'ahead') =>
    vi.fn<Fetch>(async (url) => {
        if (url === RAW) return new Response(source)
        if (url === COMPARE) return Response.json({ status })
        if (url.endsWith('/commits/develop')) return new Response(COMMIT)
        return new Response('Not Found', { status: 404 })
    })

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'api-sync-'))
})

afterEach(() => {
    vi.unstubAllEnvs()
    fs.rmSync(root, { recursive: true, force: true })
})

describe('readCommit', () => {
    it('reads the commit from the first line', () => {
        expect(readCommit(`${headerLine(COMMIT)}\n${SOURCE}`)).toBe(COMMIT)
    })

    it('rejects a copy whose first line names no commit', () => {
        expect(() => readCommit(SOURCE)).toThrow(/line 1/)
    })
})

describe('syncCopy', () => {
    it('resolves a branch to its commit and writes the file below the header line', async () => {
        const fetch = backend()

        const commit = await syncCopy({ root, ref: 'develop', fetch })

        expect(commit).toBe(COMMIT)
        expect(fetch).toHaveBeenCalledWith(
            'https://api.github.com/repos/vitruv-tools/Vitruv-DevWebHub-Backend/commits/develop',
            expect.objectContaining({
                headers: expect.objectContaining({ Accept: 'application/vnd.github.sha' }),
            }),
        )
        expect(fs.readFileSync(copyPath(), 'utf8')).toBe(`${headerLine(COMMIT)}\n${SOURCE}`)
    })

    it('takes a full commit hash as it is', async () => {
        const fetch = backend()

        await syncCopy({ root, ref: COMMIT, fetch })

        expect(fetch).toHaveBeenCalledTimes(1)
        expect(fetch).toHaveBeenCalledWith(RAW)
    })

    it('writes LF line ends when the backend file has CRLF', async () => {
        await syncCopy({ root, ref: COMMIT, fetch: backend(SOURCE.replaceAll('\n', '\r\n')) })

        expect(fs.readFileSync(copyPath(), 'utf8')).toBe(`${headerLine(COMMIT)}\n${SOURCE}`)
    })

    it('fails when GitHub answers with something other than a commit hash', async () => {
        const fetch = vi.fn<Fetch>(async () => new Response('{"sha":"abc"}'))

        await expect(syncCopy({ root, ref: 'develop', fetch })).rejects.toThrow(/commit hash/)
        expect(fs.existsSync(copyPath())).toBe(false)
    })

    it('fails with the URL when the download fails and leaves the copy alone', async () => {
        writeCopy('unchanged')

        await expect(syncCopy({ root, ref: 'main', fetch: backend() })).rejects.toThrow(
            /404.*commits\/main/,
        )
        expect(fs.readFileSync(copyPath(), 'utf8')).toBe('unchanged')
    })
})

describe('checkCopy', () => {
    it('passes when the copy equals the backend file at the named commit', async () => {
        writeCopy(`${headerLine(COMMIT)}\n${SOURCE}`)
        const fetch = backend()

        const result = await checkCopy({ root, fetch })

        expect(result).toEqual({ ok: true, commit: COMMIT })
        expect(fetch).toHaveBeenCalledWith(RAW)
        expect(fetch).toHaveBeenCalledWith(
            COMPARE,
            expect.objectContaining({
                headers: expect.objectContaining({ Accept: 'application/vnd.github+json' }),
            }),
        )
    })

    it('passes when the named commit is the head of the backend develop', async () => {
        writeCopy(`${headerLine(COMMIT)}\n${SOURCE}`)

        expect(await checkCopy({ root, fetch: backend(SOURCE, 'identical') })).toEqual({
            ok: true,
            commit: COMMIT,
        })
    })

    it.each(['behind', 'diverged'])(
        'fails when the named commit is not on the backend develop (%s)',
        async (status) => {
            writeCopy(`${headerLine(COMMIT)}\n${SOURCE}`)

            expect(await checkCopy({ root, fetch: backend(SOURCE, status) })).toEqual({
                ok: false,
                commit: COMMIT,
                notOn: 'develop',
            })
        },
    )

    it('sends GITHUB_TOKEN with the comparison when it is set', async () => {
        vi.stubEnv('GITHUB_TOKEN', 'token-1')
        writeCopy(`${headerLine(COMMIT)}\n${SOURCE}`)
        const fetch = backend()

        await checkCopy({ root, fetch })

        expect(fetch).toHaveBeenCalledWith(
            COMPARE,
            expect.objectContaining({
                headers: expect.objectContaining({ Authorization: 'Bearer token-1' }),
            }),
        )
    })

    it('fails with the URL when GitHub does not know the named commit', async () => {
        writeCopy(`${headerLine(COMMIT)}\n${SOURCE}`)
        const fetch = vi.fn<Fetch>(async (url) =>
            url === RAW ? new Response(SOURCE) : new Response('Not Found', { status: 404 }),
        )

        await expect(checkCopy({ root, fetch })).rejects.toThrow(/404.*compare/)
    })

    it('ignores CRLF line ends of a Windows working copy', async () => {
        writeCopy(`${headerLine(COMMIT)}\n${SOURCE}`.replaceAll('\n', '\r\n'))

        expect(await checkCopy({ root, fetch: backend() })).toEqual({ ok: true, commit: COMMIT })
    })

    it('fails on an edited line and names its line number in the copy', async () => {
        writeCopy(`${headerLine(COMMIT)}\n${SOURCE.replace('get', 'put')}`)

        expect(await checkCopy({ root, fetch: backend() })).toEqual({
            ok: false,
            commit: COMMIT,
            line: 5,
            copied: '    put: {}',
            source: '    get: {}',
        })
    })

    it('fails on a line missing at the end', async () => {
        writeCopy(`${headerLine(COMMIT)}\n${SOURCE.replace('    get: {}\n', '')}`)

        expect(await checkCopy({ root, fetch: backend() })).toMatchObject({
            ok: false,
            line: 5,
            source: '    get: {}',
        })
    })

    it('fails when the copy has no header line', async () => {
        writeCopy(SOURCE)

        await expect(checkCopy({ root, fetch: backend() })).rejects.toThrow(/line 1/)
    })
})
