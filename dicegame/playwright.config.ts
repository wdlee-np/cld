import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './.playwright-mcp',
  timeout: 30000,
  retries: 1,
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
