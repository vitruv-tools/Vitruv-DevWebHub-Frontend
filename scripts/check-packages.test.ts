// @vitest-environment node
import path from 'node:path'
import { checkPackages, formatReport } from './check-packages.mjs'

// Spec 007 FR-016, contracts/package-rules.md: each fixture file under
// check-packages-fixtures/ is one import case.
const root = path.join(import.meta.dirname, 'check-packages-fixtures')
const HUB = 'platforms/hub/src'
const SRC_HUB = 'src/modules/inconsistency-hub'

type Violation = {
    importer: string
    target: string
    importerPackage: string
    targetPackage: string
}

const result = checkPackages({ root, baseline: [] })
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
        expect(formatReport({ ...result, newViolations: violations })).toContain(
            `${importerPackage} → ${targetPackage}`,
        )
    })

    it('lets a test file import src/test-helper, but not production code', () => {
        expect(violationsOf(`${SRC_HUB}/hub.test.ts`)).toEqual([])
        expect(violationsOf(`${SRC_HUB}/uses-test-helper.ts`)).toMatchObject([
            { importerPackage: 'hub', targetPackage: 'assembly' },
        ])
    })

    it('applies the test-helper rule also within the root application', () => {
        // Copilot review of PR #49: src/app and src/test-helper both belong to the assembly.
        expect(violationsOf('src/app/uses-test-helper.ts')).toMatchObject([
            { importerPackage: 'assembly', targetPackage: 'assembly' },
        ])
        expect(violationsOf('src/test-helper/uses-helper.ts')).toEqual([])
    })

    it('checks relative imports into folder-mapped code against the table only', () => {
        expect(violationsOf(`${SRC_HUB}/allowed-relative.ts`)).toEqual([])
        expect(violationsOf(`${SRC_HUB}/forbidden-relative.ts`)).toMatchObject([
            {
                target: 'src/modules/model-editor/editor-type.ts',
                importerPackage: 'hub',
                targetPackage: 'editor',
            },
        ])
        expect(violationsOf('src/common/uses-editor.ts')).toMatchObject([
            { importerPackage: 'ui-common', targetPackage: 'editor' },
        ])
    })

    it('lets folder-mapped code import the workspaces the root package.json declares', () => {
        expect(violationsOf('src/modules/model-editor/uses-model.ts')).toEqual([])
        expect(violationsOf('src/modules/model-editor/uses-undeclared.ts')).toMatchObject([
            { importerPackage: 'editor', targetPackage: 'api-client' },
        ])
    })

    it('does not check imports within one target package', () => {
        expect(violationsOf('src/modules/users/user.ts')).toEqual([])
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
        expect(formatReport({ ...result, newViolations: [], staleEntries: [] })).toContain(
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

    describe('baseline', () => {
        const entries = (): { importer: string; target: string }[] =>
            result.violations.map(({ importer, target }: Violation) => ({ importer, target }))
        const known = {
            importer: `${SRC_HUB}/forbidden-relative.ts`,
            target: 'src/modules/model-editor/editor-type.ts',
        }

        it('reports every violation as new without a baseline', () => {
            expect(result.newViolations).toHaveLength(result.violations.length)
            expect(result.ok).toBe(false)
        })

        it('passes a violation listed in the baseline', () => {
            const withBaseline = checkPackages({ root, baseline: entries() })
            expect(withBaseline.newViolations).toEqual([])
            expect(withBaseline.staleEntries).toEqual([])
            expect(withBaseline.manifestErrors).toHaveLength(1)
        })

        it('fails a new violation that the baseline does not list', () => {
            const baseline = entries().filter((entry) => entry.importer !== known.importer)
            const checked = checkPackages({ root, baseline })
            expect(checked.newViolations).toMatchObject([known])
            expect(checked.ok).toBe(false)
        })

        it('fails an entry that no longer occurs', () => {
            const stale = { importer: `${SRC_HUB}/allowed-relative.ts`, target: known.target }
            const checked = checkPackages({ root, baseline: [...entries(), stale] })
            expect(checked.newViolations).toEqual([])
            expect(checked.staleEntries).toEqual([stale])
            expect(checked.ok).toBe(false)
        })

        it('fails a swapped import as a new and a stale entry', () => {
            const swapped = { ...known, target: 'src/modules/model-editor/other-editor-type.ts' }
            const baseline = [
                ...entries().filter((entry) => entry.importer !== known.importer),
                swapped,
            ]
            const checked = checkPackages({ root, baseline })
            expect(checked.newViolations).toMatchObject([known])
            expect(checked.staleEntries).toEqual([swapped])
        })
    })
})
