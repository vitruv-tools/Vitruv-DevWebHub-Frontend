// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkPackages, formatReport } from './check-packages.mjs'

// Spec 007 FR-016, contracts/package-rules.md: each fixture file under
// check-packages-fixtures/ is one import case.
const root = path.join(import.meta.dirname, 'check-packages-fixtures')
const HUB = 'platforms/hub/src'

type Violation = {
    importer: string
    target: string
    importerPackage: string
    targetPackage: string
}

const result = checkPackages({ root })
const violationsOf = (importer: string): Violation[] =>
    result.violations.filter((violation: Violation) => violation.importer === importer)

describe('check-packages', () => {
    it('passes a package-name import of the public entry src/index.ts', () => {
        expect(violationsOf(`${HUB}/package-name-import.ts`)).toEqual([])
    })

    it.each([
        [
            'a relative import into another package',
            `${HUB}/relative-into-package.ts`,
            'hub',
            'editor',
        ],
        ['a deep import', `${HUB}/deep-import.ts`, 'hub', 'model'],
        ['an undeclared package', `${HUB}/undeclared.ts`, 'hub', 'api-client'],
        [
            'a pair the table forbids',
            'packages/api-client/src/forbidden-pair.ts',
            'api-client',
            'model',
        ],
        ['a type-only import', `${HUB}/type-only.ts`, 'hub', 'editor'],
        ['a re-export', `${HUB}/re-export.ts`, 'hub', 'editor'],
        ['a dynamic import', `${HUB}/dynamic-import.ts`, 'hub', 'editor'],
    ])('fails %s and names both packages', (_case, importer, importerPackage, targetPackage) => {
        const violations = violationsOf(importer)
        expect(violations).toHaveLength(1)
        expect(violations[0]).toMatchObject({ importerPackage, targetPackage })
        expect(formatReport({ ...result, violations })).toContain(
            `${importerPackage} → ${targetPackage}`,
        )
    })

    it('lets a test file of a package import src/test-helper', () => {
        expect(violationsOf(`${HUB}/hub.test.ts`)).toEqual([])
    })

    it('applies the test-helper rule also within the root application', () => {
        // Copilot review of PR #49: src/app and src/test-helper both belong to the assembly.
        expect(violationsOf('src/app/uses-test-helper.ts')).toMatchObject([
            { importerPackage: 'assembly', targetPackage: 'assembly' },
        ])
        expect(violationsOf('src/test-helper/uses-helper.ts')).toEqual([])
    })

    it('lets the root application import the workspaces its package.json declares', () => {
        // The fixtures are test files only so that the test commit of a move PR may add them.
        expect(violationsOf('src/app/declared.test.ts')).toEqual([])
        expect(violationsOf('src/app/undeclared.test.ts')).toMatchObject([
            {
                importerPackage: 'assembly',
                targetPackage: 'api-client',
                reasons: [expect.stringContaining('is not declared in package.json')],
            },
        ])
    })

    it('does not check imports within one package', () => {
        expect(violationsOf('platforms/editor/src/index.ts')).toEqual([])
    })

    it('fails a workspace whose public entry is not exactly ./src/index.ts', () => {
        // Copilot review of PR #49: package-name imports must not rely on an assumed entry.
        expect(result.entryErrors).toEqual([
            {
                manifest: 'packages/interactions/package.json',
                problem: expect.stringContaining('src/index.ts does not exist'),
            },
            {
                manifest: 'packages/visualization/package.json',
                problem: expect.stringContaining('exports must be'),
            },
        ])
        expect(formatReport({ ...result, violations: [] })).toContain(
            'packages/visualization/package.json: exports must be',
        )
    })

    it('fails a workspace manifest that declares a dependency the table forbids', () => {
        expect(result.manifestErrors).toEqual([
            {
                manifest: 'packages/model/package.json',
                dependency: '@vitruv-tools/devwebhub-editor',
                importerPackage: 'model',
                targetPackage: 'editor',
            },
        ])
    })

    it('fails on any error and counts each one in the report', () => {
        const errors =
            result.violations.length + result.manifestErrors.length + result.entryErrors.length
        expect(result.ok).toBe(false)
        expect(formatReport(result).split('\n').at(-1)).toBe(`${errors} error(s)`)
    })

    describe('a tree whose only error is one import', () => {
        // One violation alone fails the check; there is no list of known violations.
        const checkTree = (rootDependencies: Record<string, string>) => {
            const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'check-packages-'))
            const write = (file: string, text: string) => {
                fs.mkdirSync(path.dirname(path.join(tree, file)), { recursive: true })
                fs.writeFileSync(path.join(tree, file), text)
            }
            const json = (value: object) => JSON.stringify(value)
            try {
                write('package.json', json({ name: 'tree', dependencies: rootDependencies }))
                write('tsconfig.app.json', json({ compilerOptions: { module: 'ESNext' } }))
                write(
                    'packages/model/package.json',
                    json({ name: MODEL, exports: { '.': './src/index.ts' } }),
                )
                write('packages/model/src/index.ts', 'export const model = 1\n')
                write('src/main.ts', `import { model } from '${MODEL}'\nexport const m = model\n`)
                return checkPackages({ root: tree })
            } finally {
                fs.rmSync(tree, { recursive: true, force: true })
            }
        }
        const MODEL = '@vitruv-tools/devwebhub-model'

        it('passes once the import is declared', () => {
            expect(checkTree({ [MODEL]: '*' })).toMatchObject({ violations: [], ok: true })
        })

        it('fails while the import is undeclared', () => {
            const checked = checkTree({})
            expect(checked.violations).toMatchObject([{ importer: 'src/main.ts' }])
            expect(checked.manifestErrors).toEqual([])
            expect(checked.entryErrors).toEqual([])
            expect(checked.ok).toBe(false)
        })
    })
})
