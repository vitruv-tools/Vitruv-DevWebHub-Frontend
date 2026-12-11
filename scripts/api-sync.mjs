// Copy of the backend's OpenAPI file (spec 007 research R6, decision 58).
//
//   node scripts/api-sync.mjs <backend-ref>   (npm run api:sync -- <backend-ref>)
//     downloads VitruviusServer-openapi.yaml of the backend at <backend-ref> (branch, tag or
//     commit) and writes it to packages/api-client/openapi/ below a line naming the commit.
//   node scripts/api-sync.mjs --check         (CI job api-contract)
//     downloads the file at the commit named on line 1 and fails if the copy differs or if the
//     commit is not on the backend's develop (a copy from an unmerged backend branch).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const REPOSITORY = 'vitruv-tools/Vitruv-DevWebHub-Backend'
const SOURCE_FILE = 'VitruviusServer-openapi.yaml'
const BACKEND_BRANCH = 'develop'
export const COPY_FILE = `packages/api-client/openapi/${SOURCE_FILE}`
const COMMIT_PATTERN = /^[0-9a-f]{40}$/
const HEADER_PATTERN = new RegExp(`^# Copy of ${REPOSITORY} at commit ([0-9a-f]{40})\\b`)

/** @typedef {(url: string, init?: RequestInit) => Promise<Response>} Fetch */

/** @param {string} commit */
export const headerLine = (commit) =>
    `# Copy of ${REPOSITORY} at commit ${commit}; do not edit, run npm run api:sync -- <backend-ref>`

/** @param {string} text */
const lines = (text) => text.replaceAll('\r\n', '\n').split('\n')

/** @param {string} copy text of the copy */
export function readCommit(copy) {
    const match = HEADER_PATTERN.exec(lines(copy)[0])
    if (!match) throw new Error(`${COPY_FILE}: line 1 must be "${headerLine('<commit>')}"`)
    return match[1]
}

/** @param {Fetch} fetch @param {string} url @param {RequestInit} [init] */
async function download(fetch, url, init) {
    const response = init ? await fetch(url, init) : await fetch(url)
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`)
    return response.text()
}

/** @param {string} accept media type of the GitHub API response */
function apiHeaders(accept) {
    const headers = { Accept: accept }
    const token = process.env.GITHUB_TOKEN
    if (token) headers.Authorization = `Bearer ${token}`
    return headers
}

/** @param {Fetch} fetch @param {string} ref */
async function resolveCommit(fetch, ref) {
    if (COMMIT_PATTERN.test(ref)) return ref
    const url = `https://api.github.com/repos/${REPOSITORY}/commits/${encodeURIComponent(ref)}`
    const headers = apiHeaders('application/vnd.github.sha')
    const commit = (await download(fetch, url, { headers })).trim()
    if (!COMMIT_PATTERN.test(commit)) throw new Error(`${url} gave no commit hash: ${commit}`)
    return commit
}

/**
 * Whether `commit` is on the backend's develop, i.e. develop is at or ahead of it.
 *
 * @param {Fetch} fetch @param {string} commit
 */
async function isOnBackendBranch(fetch, commit) {
    const url = `https://api.github.com/repos/${REPOSITORY}/compare/${commit}...${BACKEND_BRANCH}?per_page=1`
    const headers = apiHeaders('application/vnd.github+json')
    const { status } = JSON.parse(await download(fetch, url, { headers }))
    return status === 'ahead' || status === 'identical'
}

/** @param {Fetch} fetch @param {string} commit */
const downloadSource = (fetch, commit) =>
    download(fetch, `https://raw.githubusercontent.com/${REPOSITORY}/${commit}/${SOURCE_FILE}`)

/**
 * Replaces the copy with the backend file at `ref`; returns the commit.
 *
 * @param {{ root: string, ref: string, fetch?: Fetch }} input
 */
export async function syncCopy({ root, ref, fetch = globalThis.fetch }) {
    const commit = await resolveCommit(fetch, ref)
    const source = await downloadSource(fetch, commit)
    const file = path.join(root, COPY_FILE)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, [headerLine(commit), ...lines(source)].join('\n'))
    return commit
}

/**
 * Compares the copy, apart from line 1, with the backend file at the commit named on line 1,
 * then checks that this commit is on the backend's develop.
 *
 * @param {{ root: string, fetch?: Fetch }} input
 * @returns {Promise<{ ok: true, commit: string } |
 *   { ok: false, commit: string, line: number, copied?: string, source?: string } |
 *   { ok: false, commit: string, notOn: string }>}
 */
export async function checkCopy({ root, fetch = globalThis.fetch }) {
    const copy = fs.readFileSync(path.join(root, COPY_FILE), 'utf8')
    const commit = readCommit(copy)
    const copied = lines(copy).slice(1)
    const source = lines(await downloadSource(fetch, commit))
    for (let i = 0; i < Math.max(copied.length, source.length); i++) {
        if (copied[i] !== source[i]) {
            return { ok: false, commit, line: i + 2, copied: copied[i], source: source[i] }
        }
    }
    if (!(await isOnBackendBranch(fetch, commit))) {
        return { ok: false, commit, notOn: BACKEND_BRANCH }
    }
    return { ok: true, commit }
}

async function main() {
    const root = process.cwd()
    const [arg] = process.argv.slice(2)
    if (!arg || (arg.startsWith('-') && arg !== '--check')) {
        console.error(
            'Usage: npm run api:sync -- <backend-ref>, or node scripts/api-sync.mjs --check',
        )
        process.exitCode = 2
        return
    }
    if (arg !== '--check') {
        const commit = await syncCopy({ root, ref: arg })
        console.log(`Wrote ${COPY_FILE} from ${REPOSITORY} at ${commit}`)
        return
    }
    const result = await checkCopy({ root })
    if (result.ok) {
        console.log(`${COPY_FILE} equals ${SOURCE_FILE} of ${REPOSITORY} at ${result.commit}`)
        return
    }
    if ('notOn' in result) {
        console.error(
            [
                `${COPY_FILE} names ${result.commit}, which is not on ${result.notOn} of ${REPOSITORY}.`,
                `Merge the backend change first, then run npm run api:sync -- ${result.notOn}.`,
            ].join('\n'),
        )
        process.exitCode = 1
        return
    }
    const show = (text) => (text === undefined ? '(no line)' : JSON.stringify(text))
    console.error(
        [
            `${COPY_FILE}:${result.line} differs from ${SOURCE_FILE} at ${result.commit}`,
            `  copy:    ${show(result.copied)}`,
            `  backend: ${show(result.source)}`,
            'Do not edit the copy; run npm run api:sync -- <backend-ref> instead.',
        ].join('\n'),
    )
    process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    main().catch((error) => {
        console.error(error instanceof Error ? error.message : error)
        process.exitCode = 1
    })
}
