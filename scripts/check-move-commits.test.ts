// @vitest-environment node
import { readFileSync } from 'node:fs'
import { checkMoveCommits, type MoveCommit } from './check-move-commits.mjs'

// Spec 007 research R3: a pull request of kind "move" has a scaffold, a rename-only and an
// import-only commit, optionally preceded by a commit that only adds or changes tests.

type Change = MoveCommit['files'][number]

const commit = (subject: string, files: Change[]): MoveCommit => ({ sha: subject, subject, files })
const rename = (oldPath: string, path: string, similarity = 100): Change => ({
    status: 'R',
    oldPath,
    path,
    similarity,
    before: '',
    after: '',
    removedLines: [],
    addedLines: [],
})
const edit = (
    path: string,
    before: string,
    after: string,
    removedLines: number[],
    addedLines: number[],
): Change => ({ status: 'M', path, before, after, removedLines, addedLines })
const add = (path: string, after: string): Change => ({
    ...edit(
        path,
        '',
        after,
        [],
        after.split('\n').map((_line, index) => index + 1),
    ),
    status: 'A',
})
const manifest = (dependencies: object, version = '0.0.0') =>
    JSON.stringify({ name: 'm', version, dependencies }, null, 4)
const scaffold = commit('scaffold', [
    add('packages/model/package.json', manifest({})),
    add('packages/model/tsconfig.json', '{ "extends": "../../tsconfig.base.json" }\n'),
    add('packages/model/src/index.ts', 'export {}\n'),
    edit('package.json', manifest({}), manifest({ '@vitruv-tools/devwebhub-model': '*' }), [], [4]),
    edit('package-lock.json', '{}', '{ }', [1], [1]),
    edit('sonar-project.properties', 'a=src/x\n', 'a=packages/model/src/x\n', [1], [1]),
])
const move = commit('move', [
    rename('src/modules/model-editor/types/a.ts', 'packages/model/src/types/a.ts'),
])
const importLine = (from: string) => `import { a } from '${from}'\n\nexport const b = a\n`
const imports = commit('imports', [
    edit(
        'platforms/hub/src/b.ts',
        importLine('../../../model-editor/types/a.ts'),
        importLine('@vitruv-tools/devwebhub-model'),
        [1],
        [1],
    ),
])

describe('check-move-commits', () => {
    it('passes scaffold, move and import commits', () => {
        expect(checkMoveCommits([scaffold, move, imports])).toEqual([])
    })

    it('passes a leading commit that only changes tests', () => {
        const tests = commit('tests', [
            edit('src/modules/model-editor/a.test.ts', '', "it('x', () => {})\n", [], [1]),
            edit('src/test-helper/model.ts', '', 'export const m = 1\n', [], [1]),
        ])
        expect(checkMoveCommits([tests, scaffold, move, imports])).toEqual([])
    })

    it('fails a leading commit that changes production code', () => {
        const production = commit('fix', [edit('src/main.tsx', 'a\n', 'b\n', [1], [1])])
        expect(checkMoveCommits([production, scaffold, move, imports])).toEqual([
            expect.stringContaining('only test files'),
        ])
    })

    it('fails a scaffold commit with other changes', () => {
        // Copilot review of PR #49: the scaffold commit must not hide production changes.
        const withCode = commit('scaffold', [
            ...scaffold.files,
            edit('src/main.tsx', 'a\n', 'b\n', [1], [1]),
            add('packages/model/src/model.ts', 'export const m = 1\n'),
            edit('package.json', manifest({}), manifest({}, '1.0.0'), [3], [3]),
        ])
        const withEntryCode = commit('scaffold', [
            add('packages/model/src/index.ts', 'export const m = 1\n'),
        ])
        expect(checkMoveCommits([withCode, move, imports])).toEqual([
            expect.stringContaining('src/main.tsx'),
            expect.stringContaining('packages/model/src/model.ts'),
            expect.stringContaining('package.json: changes outside the dependency fields'),
        ])
        expect(checkMoveCommits([withEntryCode, move, imports])).toEqual([
            expect.stringContaining('packages/model/src/index.ts'),
        ])
    })

    it.each([[[move, imports]], [[scaffold, scaffold, scaffold, move, imports]]])(
        'fails any other number of commits',
        (commits) => {
            expect(checkMoveCommits(commits)).toEqual([expect.stringContaining('three commits')])
        },
    )

    it('fails a move commit with an edited or added file', () => {
        const edited = commit('move', [rename('src/a.ts', 'packages/model/src/a.ts', 97)])
        const added = commit('move', [edit('packages/model/src/new.ts', '', 'x\n', [], [1])])
        expect(checkMoveCommits([scaffold, edited, imports])).toEqual([
            expect.stringContaining('src/a.ts'),
        ])
        expect(checkMoveCommits([scaffold, added, imports])).toEqual([
            expect.stringContaining('packages/model/src/new.ts'),
        ])
    })

    it('accepts import, export and whole vi.mock changes in the import commit', () => {
        const before = [
            "import { a } from '../a.ts'",
            "vi.mock('../a.ts', () => ({",
            '    a: 1,',
            '}))',
            "export { a } from '../a.ts'",
            '',
        ].join('\n')
        const after = [
            'import {',
            '    a,',
            "} from '@vitruv-tools/devwebhub-model'",
            "vi.mock('@vitruv-tools/devwebhub-model', async (importOriginal) => ({",
            '    ...(await importOriginal()),',
            '    a: 1,',
            '}))',
            "export * from './a.ts'",
            '',
        ].join('\n')
        const change = edit('src/x.test.ts', before, after, [1, 2, 5], [1, 2, 3, 4, 5, 8])
        expect(checkMoveCommits([scaffold, move, commit('imports', [change])])).toEqual([])
    })

    it('fails other code changes in the import commit', () => {
        const before = "import { a } from '../a.ts'\n\nexport const b = a\n"
        const after = "import { a } from '../a.ts'\n\nexport const b = a + 1\n"
        const change = edit('src/b.ts', before, after, [3], [3])
        expect(checkMoveCommits([scaffold, move, commit('imports', [change])])).toEqual([
            expect.stringContaining('src/b.ts:3: removed'),
            expect.stringContaining('src/b.ts:3: added'),
        ])
    })

    it('fails a code change on a line that also holds an import', () => {
        // Copilot review of PR #49: the import on the same line must not cover the code change.
        const before = "import { a } from '../a.ts'; export const b = 1\n"
        const after = "import { a } from '@vitruv-tools/devwebhub-model'; export const b = 2\n"
        const change = edit('src/b.ts', before, after, [1], [1])
        expect(checkMoveCommits([scaffold, move, commit('imports', [change])])).toEqual([
            expect.stringContaining('src/b.ts:1: removed'),
            expect.stringContaining('src/b.ts:1: added'),
        ])
    })

    it('accepts dependency fields, lock file, baseline and folder mapping only', () => {
        const mapping = (folders: string) =>
            `const A = 1\n// folder-mapping:start\nconst FOLDER_MAPPING = [${folders}]\n// folder-mapping:end\n`
        const allowed = commit('imports', [
            edit('packages/model/package.json', manifest({}), manifest({ x: '*' }), [], [4]),
            edit('package-lock.json', '{}', '{ }', [1], [1]),
            edit('package-baseline.json', '[]', '[ ]', [1], [1]),
            edit('scripts/check-packages.mjs', mapping("'a', 'b'"), mapping("'a'"), [3], [3]),
        ])
        expect(checkMoveCommits([scaffold, move, allowed])).toEqual([])

        const notAllowed = commit('imports', [
            edit('packages/model/package.json', manifest({}), manifest({}, '1.0.0'), [3], [3]),
            edit('scripts/check-packages.mjs', mapping("'a'"), mapping("'a'") + 'x\n', [], [5]),
            edit('README.md', 'a\n', 'b\n', [1], [1]),
        ])
        expect(checkMoveCommits([scaffold, move, notAllowed])).toEqual([
            expect.stringContaining('packages/model/package.json'),
            expect.stringContaining('scripts/check-packages.mjs'),
            expect.stringContaining('README.md'),
        ])
    })

    it('accepts a folder mapping change in the real check-packages.mjs', () => {
        // The marker lines of the real file carry a comment after the marker.
        const before = readFileSync('scripts/check-packages.mjs', 'utf8').replace(/\r\n/g, '\n')
        const after = before.replace(
            'const FOLDER_MAPPING = [\n',
            "const FOLDER_MAPPING = [\n    ['src/new/', 'shell'],\n",
        )
        expect(after).not.toBe(before)
        const line = after.split('\n').indexOf("    ['src/new/', 'shell'],") + 1
        const change = edit('scripts/check-packages.mjs', before, after, [], [line])
        expect(checkMoveCommits([scaffold, move, commit('imports', [change])])).toEqual([])
    })
})
