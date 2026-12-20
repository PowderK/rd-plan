import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    extensions: ['.ts', '.tsx', '.mts', '.js', '.mjs', '.json'],
    alias: {
      electron: path.resolve(__dirname, 'tests/mocks/electron.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'renderer/dist'],
  },
});
