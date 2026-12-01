/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['src/**/*.test.ts'],
        setupFiles: ['./vitest.setup.ts'],
        coverage: {
            reporter: ['text', 'json', 'json-summary'],
            thresholds: {
                lines: 88,
                functions: 83,
                branches: 75,
                statements: 88,
            },
        },
    },
});
