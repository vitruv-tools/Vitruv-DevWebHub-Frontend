// Commit check for pull requests of kind "move" (spec 007 research R3, decision 57).
//
//   node scripts/check-move-commits.mjs <base> [head]
//
// A move PR has three commits: (1) scaffold: only new package.json, tsconfig.json and an empty
// src/index.ts of the new package, the dependency fields of the root package.json,
// package-lock.json and sonar-project.properties; (2) renames only, with 100 % similarity; (3) only
// import and export statements, whole vi.mock calls, package.json dependency fields,
// package-lock.json, package-baseline.json and the folder mapping of scripts/check-packages.mjs.
// A fourth, leading commit may add or change tests (*.test.ts, *.test.tsx, src/test-helper/**).
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

/**
 * @typedef {{ status: string, path: string, oldPath?: string, similarity?: number,
 *   before: string, after: string, removedLines: number[], addedLines: number[] }} Change
 * @typedef {{ sha: string, subject: string, files: Change[] }} MoveCommit
 */

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies']
const FREE_FILES = new Set(['package-lock.json', 'package-baseline.json'])
const PACKAGE_CHECK = 'scripts/check-packages.mjs'
const SCAFFOLD_FILES =
    /^(packages|platforms)\/[^/]+\/(package\.json|tsconfig\.json|src\/index\.ts)$/
// Configuration that names moved paths (research R3), e.g. the Sonar resourceKey.
const SCAFFOLD_CONFIG = new Set(['package-lock.json', 'sonar-project.properties'])
// The marker lines may continue with a comment, as in scripts/check-packages.mjs.
const MAPPING_BLOCK = /\/\/ folder-mapping:start[^\n]*\n[\s\S]*?\/\/ folder-mapping:end[^\n]*\n/

const isTestOnly = (path) => /\.test\.tsx?$/.test(path) || path.startsWith('src/test-helper/')
const label = (commit) => `${commit.sha.slice(0, 7)} "${commit.subject}"`

/**
 * Returns a function that gives the text of a line (1-based) outside import and export
 * statements and whole vi.mock calls. Whole lines are not enough: a line can hold an import and
 * other code (Copilot review of PR #49).
 */
function codeOutsideImports(path, text) {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
    const spans = []
    for (const statement of source.statements) {
        const isImport =
            ts.isImportDeclaration(statement) ||
            ts.isImportEqualsDeclaration(statement) ||
            ts.isExportDeclaration(statement)
        const isMock =
            ts.isExpressionStatement(statement) &&
            ts.isCallExpression(statement.expression) &&
            /^vi\.(mock|doMock|unmock)$/.test(statement.expression.expression.getText(source))
        if (isImport || isMock) spans.push([statement.getStart(source), statement.end])
    }
    const lines = text.split('\n')
    const lineStarts = []
    let offset = 0
    for (const line of lines) {
        lineStarts.push(offset)
        offset += line.length + 1
    }
    return (line) => {
        const lineText = lines[line - 1] ?? ''
        let rest = ''
        for (let i = 0; i < lineText.length; i++) {
            const pos = lineStarts[line - 1] + i
            if (!spans.some(([start, end]) => pos >= start && pos < end)) rest += lineText[i]
        }
        return rest
    }
}

function withoutDependencies(json) {
    const manifest = JSON.parse(json || '{}')
    for (const field of DEPENDENCY_FIELDS) delete manifest[field]
    return JSON.stringify(manifest)
}

/** Problems of one file of the scaffold commit, or [] if the change is allowed. */
function scaffoldCommitProblems(change) {
    const { path } = change
    if (SCAFFOLD_CONFIG.has(path)) return []
    if (path === 'package.json') {
        return withoutDependencies(change.before) === withoutDependencies(change.after)
            ? []
            : [`${path}: changes outside the dependency fields`]
    }
    if (!SCAFFOLD_FILES.test(path)) return [`${path}: not allowed in the scaffold commit`]
    if (change.status !== 'A') return [`${path}: only new package files (status ${change.status})`]
    if (path.endsWith('/src/index.ts') && change.after.trim() !== 'export {}') {
        return [`${path}: the new entry must contain only export {}`]
    }
    return []
}

/** Problems of one file of the import commit, or [] if the change is allowed. */
function importCommitProblems(change) {
    const { path } = change
    if (FREE_FILES.has(path)) return []
    if (change.status !== 'M' && change.status !== 'A') {
        return [`${path}: only edits are allowed (status ${change.status})`]
    }
    if (path === 'package.json' || path.endsWith('/package.json')) {
        return withoutDependencies(change.before) === withoutDependencies(change.after)
            ? []
            : [`${path}: changes outside the dependency fields`]
    }
    if (path === PACKAGE_CHECK) {
        return change.before.replace(MAPPING_BLOCK, '') === change.after.replace(MAPPING_BLOCK, '')
            ? []
            : [`${path}: changes outside the folder mapping`]
    }
    if (!/\.tsx?$/.test(path)) return [`${path}: not allowed in the import commit`]
    const problems = []
    const check = (text, numbers, side) => {
        const outside = codeOutsideImports(path, text)
        for (const line of numbers) {
            if (outside(line).replace(/[\s;]/g, '') !== '') {
                problems.push(`${path}:${line}: ${side} line is not an import, export or vi.mock`)
            }
        }
    }
    check(change.before, change.removedLines, 'removed')
    check(change.after, change.addedLines, 'added')
    return problems
}

/**
 * Checks the commits of a move pull request, oldest first.
 *
 * @param {MoveCommit[]} commits
 * @returns {string[]} problems; empty if the commits follow research R3
 */
export function checkMoveCommits(commits) {
    let rest = commits
    if (rest.length === 4) {
        const [tests] = rest
        const production = tests.files.filter((change) => !isTestOnly(change.path))
        if (production.length > 0) {
            return [
                `${label(tests)}: a fourth, leading commit may change only test files, not ${production
                    .map((change) => change.path)
                    .join(', ')}`,
            ]
        }
        rest = rest.slice(1)
    }
    if (rest.length !== 3) {
        return [
            `expected three commits (scaffold, move, imports), or four with a leading test commit; found ${commits.length}`,
        ]
    }
    const [scaffold, move, imports] = rest
    const problems = []
    for (const change of scaffold.files) {
        problems.push(
            ...scaffoldCommitProblems(change).map((problem) => `${label(scaffold)}: ${problem}`),
        )
    }
    for (const change of move.files) {
        if (change.status !== 'R' || change.similarity !== 100) {
            problems.push(
                `${label(move)}: ${change.oldPath ?? change.path} is not a pure rename (status ${change.status}${change.similarity ?? ''})`,
            )
        }
    }
    for (const change of imports.files) {
        problems.push(
            ...importCommitProblems(change).map((problem) => `${label(imports)}: ${problem}`),
        )
    }
    return problems
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 })
const show = (sha, path) => {
    try {
        return git('show', `${sha}:${path}`)
    } catch {
        return ''
    }
}

function changedLines(sha, path) {
    const removedLines = []
    const addedLines = []
    const hunks = git('diff', '--no-ext-diff', '-U0', `${sha}^`, sha, '--', path)
    for (const [, oldStart, oldCount, newStart, newCount] of hunks.matchAll(
        /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm,
    )) {
        for (let i = 0; i < Number(oldCount ?? 1); i++) removedLines.push(Number(oldStart) + i)
        for (let i = 0; i < Number(newCount ?? 1); i++) addedLines.push(Number(newStart) + i)
    }
    return { removedLines, addedLines }
}

/** Reads the commits between base and head, oldest first. */
export function readCommits(base, head = 'HEAD') {
    return git('rev-list', '--reverse', `${base}..${head}`)
        .split('\n')
        .filter(Boolean)
        .map((sha) => ({
            sha,
            subject: git('log', '-1', '--format=%s', sha).trim(),
            files: git('diff-tree', '-r', '-M', '--no-commit-id', '--name-status', sha)
                .split('\n')
                .filter(Boolean)
                .map((row) => {
                    const [status, first, second] = row.split('\t')
                    const path = second ?? first
                    const change = {
                        status: status[0],
                        path,
                        oldPath: second ? first : undefined,
                        similarity: status.length > 1 ? Number(status.slice(1)) : undefined,
                        before: status[0] === 'A' ? '' : show(`${sha}^`, second ? first : path),
                        after: status[0] === 'D' ? '' : show(sha, path),
                    }
                    return { ...change, ...changedLines(sha, path) }
                }),
        }))
}

function main() {
    const [base, head] = process.argv.slice(2)
    if (!base) {
        console.error('usage: node scripts/check-move-commits.mjs <base> [head]')
        process.exitCode = 2
        return
    }
    const problems = checkMoveCommits(readCommits(base, head))
    for (const problem of problems) console.log(problem)
    console.log(
        problems.length === 0
            ? 'Move commits follow research R3.'
            : `${problems.length} problem(s)`,
    )
    if (problems.length > 0) process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
