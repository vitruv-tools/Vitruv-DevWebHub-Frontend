// Package check of spec 007 (FR-002, FR-003, FR-016; contracts/package-rules.md, research R2).
//
//   node scripts/check-packages.mjs                   check, exit code 1 on any error
//   node scripts/check-packages.mjs --write-baseline  write package-baseline.json
//
// Every import and re-export of the .ts/.tsx files in src/, packages/ and platforms/ (tests
// included) is resolved with the TypeScript compiler API. An import into another package is a
// violation unless the dependency table allows it, the importer declares the target and the
// import uses the target's public entry. Known violations are listed in package-baseline.json;
// new violations and entries that no longer occur fail.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const PACKAGE_SCOPE = '@vitruv-tools/devwebhub-'
const BASELINE_FILE = 'package-baseline.json'
const WORKSPACE_FOLDERS = ['packages', 'platforms']
const SOURCE_FOLDERS = ['src', ...WORKSPACE_FOLDERS]
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', 'coverage'])
const ASSEMBLY = 'assembly'

const PLATFORM_DEPENDENCIES = [
    'shell',
    'api-client',
    'model',
    'interactions',
    'visualization',
    'ui-common',
]

// Allowed internal dependencies (contracts/package-rules.md). Platforms are the workspaces in
// platforms/ and the folder-mapped editor and hub; the assembly may depend on everything.
const ALLOWED = {
    'ui-common': [],
    model: ['ui-common'],
    'api-client': ['ui-common'],
    interactions: ['ui-common', 'model', 'api-client'],
    visualization: ['ui-common', 'model'],
    shell: ['ui-common', 'model', 'api-client'],
}

// folder-mapping:start (move PRs may change this block in their import commit)
// Folder mapping while code is still in the root application (PRs 2.1–4.2). The first match
// wins; each move PR removes the folders it moves. The rest of src/ is the assembly.
const FOLDER_MAPPING = [
    ['src/modules/model-editor/', 'editor'],
    ['src/modules/inconsistency-hub/', 'hub'],
    ['src/modules/auth/', 'shell'],
    ['src/modules/users/', 'shell'],
    ['src/common/systems/', 'shell'],
    ['src/base.ts', 'shell'],
    ['src/app/ErrorBoundary.tsx', 'shell'],
    ['src/common/components/CustomTreeView', 'visualization'],
    // No code left after PR 3.1; the fixture of scripts/check-packages.test.ts still uses it.
    ['src/common/', 'ui-common'],
]
const MAPPED_PLATFORMS = ['editor', 'hub']
// folder-mapping:end
const TEST_HELPER = 'src/test-helper/'

const toPosix = (file) => file.split(path.sep).join('/')
const isTestFile = (file) => /\.(test|spec)\.tsx?$/.test(file)
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const declaredNames = (manifest) =>
    new Set(
        ['dependencies', 'devDependencies', 'peerDependencies'].flatMap((field) =>
            Object.keys(manifest[field] ?? {}),
        ),
    )
const folderOfPackageName = (name) =>
    name.startsWith(PACKAGE_SCOPE) ? name.slice(PACKAGE_SCOPE.length) : undefined

function readWorkspaces(root) {
    const workspaces = []
    for (const parent of WORKSPACE_FOLDERS) {
        const parentDir = path.join(root, parent)
        if (!fs.existsSync(parentDir)) continue
        for (const entry of fs.readdirSync(parentDir, { withFileTypes: true })) {
            const manifestFile = path.join(parentDir, entry.name, 'package.json')
            if (!entry.isDirectory() || !fs.existsSync(manifestFile)) continue
            const manifest = readJson(manifestFile)
            workspaces.push({
                folder: entry.name,
                dir: `${parent}/${entry.name}/`,
                isPlatform: parent === 'platforms',
                name: manifest.name,
                manifest,
                manifestPath: `${parent}/${entry.name}/package.json`,
                declared: declaredNames(manifest),
                entry: `${parent}/${entry.name}/src/index.ts`,
            })
        }
    }
    return workspaces
}

function listSourceFiles(root) {
    const files = []
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (SKIPPED_FOLDERS.has(entry.name)) continue
            const full = path.join(dir, entry.name)
            if (entry.isDirectory()) walk(full)
            else if (/\.tsx?$/.test(entry.name)) files.push(toPosix(path.relative(root, full)))
        }
    }
    for (const folder of SOURCE_FOLDERS) {
        if (fs.existsSync(path.join(root, folder))) walk(path.join(root, folder))
    }
    return files.sort()
}

function readCompilerOptions(root) {
    const configFile = path.join(root, 'tsconfig.app.json')
    const { config, error } = ts.readConfigFile(configFile, ts.sys.readFile)
    if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'))
    return ts.parseJsonConfigFileContent(config, ts.sys, root, undefined, configFile).options
}

function createModel(root) {
    const workspaces = readWorkspaces(root)
    const rootDeclared = declaredNames(readJson(path.join(root, 'package.json')))
    const workspaceOfFile = (file) => workspaces.find((workspace) => file.startsWith(workspace.dir))
    const workspaceByName = (specifier) =>
        workspaces.find(
            (workspace) =>
                specifier === workspace.name || specifier.startsWith(`${workspace.name}/`),
        )

    // Owning package of a file relative to the root, or undefined outside the checked folders.
    const ownerOf = (file) => {
        const workspace = workspaceOfFile(file)
        if (workspace) return { name: workspace.folder, workspace }
        if (!file.startsWith('src/')) return undefined
        const mapped = FOLDER_MAPPING.find(([prefix]) => file.startsWith(prefix))
        return { name: mapped ? mapped[1] : ASSEMBLY }
    }
    const isPlatform = (name) =>
        MAPPED_PLATFORMS.includes(name) ||
        workspaces.some((workspace) => workspace.folder === name && workspace.isPlatform)
    const allowedTargets = (name) => {
        if (name === ASSEMBLY) return undefined // everything
        if (isPlatform(name)) return PLATFORM_DEPENDENCIES
        return ALLOWED[name] ?? []
    }
    const allows = (importer, target) => {
        const targets = allowedTargets(importer)
        return targets === undefined || targets.includes(target)
    }
    const declaredBy = (owner) => (owner.workspace ? owner.workspace.declared : rootDeclared)
    return { workspaces, ownerOf, workspaceByName, allows, declaredBy }
}

function resolveImport(specifier, importer, root, options, model) {
    const workspace = model.workspaceByName(specifier)
    if (workspace) {
        // Workspace names are resolved from the manifests, as npm links them: only "." is
        // exported, so any longer path is a deep import.
        const isEntry = specifier === workspace.name
        const rest = specifier.slice(workspace.name.length + 1)
        return {
            file: isEntry ? workspace.entry : `${workspace.dir}${rest}`,
            byName: true,
            isEntry,
        }
    }
    const { resolvedModule } = ts.resolveModuleName(
        specifier,
        path.join(root, importer),
        options,
        ts.sys,
    )
    if (!resolvedModule || resolvedModule.isExternalLibraryImport) return undefined
    const file = toPosix(path.relative(root, resolvedModule.resolvedFileName))
    if (file.startsWith('..') || file.split('/').includes('node_modules')) return undefined
    return { file, byName: false, isEntry: false }
}

function reasonsFor(importer, owner, resolved, targetOwner, model) {
    const reasons = []
    if (targetOwner.name === ASSEMBLY && resolved.file.startsWith(TEST_HELPER)) {
        if (isTestFile(importer)) return reasons
        reasons.push('test helpers are for tests only')
        return reasons
    }
    if (!model.allows(owner.name, targetOwner.name))
        reasons.push('not allowed by the dependency table')
    const target = targetOwner.workspace
    if (target) {
        // Declared dependencies and public entry points need the target's manifest, so they
        // apply once the target is a workspace (package rules, "Folder mapping").
        if (!model.declaredBy(owner).has(target.name)) {
            reasons.push(
                `${target.name} is not declared in ${owner.workspace?.manifestPath ?? 'package.json'}`,
            )
        }
        if (!resolved.byName) reasons.push('relative path into another package')
        else if (!resolved.isEntry) reasons.push(`deep import; use ${target.name}`)
    }
    return reasons
}

function checkManifests(model) {
    const errors = []
    for (const workspace of model.workspaces) {
        for (const dependency of [...workspace.declared].sort()) {
            const targetPackage = folderOfPackageName(dependency)
            if (targetPackage === undefined || targetPackage === workspace.folder) continue
            if (!model.allows(workspace.folder, targetPackage)) {
                errors.push({
                    manifest: workspace.manifestPath,
                    dependency,
                    importerPackage: workspace.folder,
                    targetPackage,
                })
            }
        }
    }
    return errors
}

// Package manifest of spec 007 data-model.md: the public entry is the only export.
const PUBLIC_EXPORTS = JSON.stringify({ '.': './src/index.ts' })

/** Package-name imports are resolved to src/index.ts, so every workspace must provide it. */
function checkEntries(root, model) {
    const errors = []
    for (const workspace of model.workspaces) {
        if (JSON.stringify(workspace.manifest.exports) !== PUBLIC_EXPORTS) {
            errors.push({
                manifest: workspace.manifestPath,
                problem: `exports must be ${PUBLIC_EXPORTS} only`,
            })
        }
        if (!fs.existsSync(path.join(root, workspace.entry))) {
            errors.push({
                manifest: workspace.manifestPath,
                problem: `${workspace.entry} does not exist`,
            })
        }
    }
    return errors
}

const entryKey = ({ importer, target }) => `${importer}\n${target}`
const byKey = (a, b) => (entryKey(a) < entryKey(b) ? -1 : entryKey(a) > entryKey(b) ? 1 : 0)

/**
 * Checks the package rules below `root`.
 *
 * @param {{ root: string, baseline?: { importer: string, target: string }[] }} input
 */
export function checkPackages({ root, baseline = [] }) {
    const options = readCompilerOptions(root)
    const model = createModel(root)
    const found = new Map()
    for (const importer of listSourceFiles(root)) {
        const owner = model.ownerOf(importer)
        if (!owner) continue // a folder in packages/ or platforms/ without a manifest
        const text = fs.readFileSync(path.join(root, importer), 'utf8')
        const { importedFiles } = ts.preProcessFile(text, true, true)
        for (const { fileName: specifier } of importedFiles) {
            const resolved = resolveImport(specifier, importer, root, options, model)
            const targetOwner = resolved && model.ownerOf(resolved.file)
            if (!targetOwner) continue
            // The test-helper rule applies also within the assembly, which owns src/test-helper.
            const intoTestHelper =
                resolved.file.startsWith(TEST_HELPER) && !importer.startsWith(TEST_HELPER)
            if (targetOwner.name === owner.name && !intoTestHelper) continue
            const reasons = reasonsFor(importer, owner, resolved, targetOwner, model)
            if (reasons.length === 0) continue
            const violation = {
                importer,
                target: resolved.file,
                importerPackage: owner.name,
                targetPackage: targetOwner.name,
                reasons,
            }
            const known = found.get(entryKey(violation))
            if (known) known.reasons = [...new Set([...known.reasons, ...reasons])]
            else found.set(entryKey(violation), violation)
        }
    }
    const violations = [...found.values()].sort(byKey)
    const baselineKeys = new Set(baseline.map(entryKey))
    const newViolations = violations.filter((violation) => !baselineKeys.has(entryKey(violation)))
    const staleEntries = baseline.filter((entry) => !found.has(entryKey(entry)))
    const manifestErrors = checkManifests(model)
    const entryErrors = checkEntries(root, model)
    return {
        violations,
        newViolations,
        staleEntries,
        manifestErrors,
        entryErrors,
        ok:
            newViolations.length === 0 &&
            staleEntries.length === 0 &&
            manifestErrors.length === 0 &&
            entryErrors.length === 0,
    }
}

/** Formats the errors of a check result, one line each. */
export function formatReport({
    violations,
    newViolations,
    staleEntries,
    manifestErrors,
    entryErrors = [],
}) {
    const lines = []
    for (const v of newViolations) {
        lines.push(
            `${v.importerPackage} → ${v.targetPackage}: ${v.importer} imports ${v.target} (${v.reasons.join('; ')})`,
        )
    }
    for (const entry of staleEntries) {
        lines.push(
            `stale baseline entry: ${entry.importer} no longer imports ${entry.target}; remove it from ${BASELINE_FILE}`,
        )
    }
    for (const e of manifestErrors) {
        lines.push(
            `${e.importerPackage} → ${e.targetPackage}: ${e.manifest} declares ${e.dependency}, which the dependency table does not allow`,
        )
    }
    for (const e of entryErrors) lines.push(`${e.manifest}: ${e.problem}`)
    const known = violations.length - newViolations.length
    lines.push(`${lines.length} error(s); ${known} known violation(s) in ${BASELINE_FILE}`)
    return lines.join('\n')
}

function main() {
    const root = process.cwd()
    const baselineFile = path.join(root, BASELINE_FILE)
    if (process.argv.includes('--write-baseline')) {
        const { violations } = checkPackages({ root })
        const entries = violations.map(({ importer, target }) => ({ importer, target }))
        fs.writeFileSync(baselineFile, `${JSON.stringify(entries, null, 4)}\n`)
        console.log(`Wrote ${entries.length} entries to ${BASELINE_FILE}`)
        return
    }
    const baseline = fs.existsSync(baselineFile) ? readJson(baselineFile) : []
    const result = checkPackages({ root, baseline })
    console.log(formatReport(result))
    if (!result.ok) process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
