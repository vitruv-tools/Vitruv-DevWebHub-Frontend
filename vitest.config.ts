import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
    test: {
        globals: true,
        environment: 'jsdom',
        // Fixture trees of the scripts contain test files that are data, not tests.
        exclude: [...configDefaults.exclude, 'scripts/*-fixtures/**', 'e2e/**'],
        coverage: {
            provider: 'v8',
            reporter: ['text-summary', 'json-summary', 'lcov', 'html'],
            reportsDirectory: 'coverage',
            include: ['{src,packages/*/src,platforms/*/src}/**/*.{ts,tsx}'],
            exclude: ['**/*.{test,spec}.{ts,tsx}', '**/__tests__/**', '**/*.d.ts', 'src/main.tsx'],
        },
    },
})
