import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Valores falsos: los tests no llaman a Anthropic ni necesitan un .env
    env: { ANTHROPIC_API_KEY: 'test-key', ACCESS_CODE: 'test-code' },
  },
});
