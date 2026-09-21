import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.tsx'],
    env: { NEXT_PUBLIC_API_BASE_URL: 'http://127.0.0.1:3001/api/v1' },
    restoreMocks: true,
    unstubGlobals: true,
  },
});
