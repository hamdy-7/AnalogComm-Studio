import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/dsp/__tests__/**/*.test.ts'],
  },
});
