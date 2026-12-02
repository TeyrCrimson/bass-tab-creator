import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'tests/e2e',
	timeout: 60_000,
	retries: 0,
	reporter: 'list',
	use: { baseURL: 'http://localhost:4173', serviceWorkers: 'allow' },
	webServer: { command: 'npx vite build && npx vite preview --port 4173 --strictPort', port: 4173, timeout: 240_000, reuseExistingServer: false },
	projects: [
		{ name: 'pixel-7', use: { ...devices['Pixel 7'] } },
		{ name: 'iphone-14', use: { ...devices['iPhone 14'] } },
		{ name: 'desktop-chrome', use: { ...devices['Desktop Chrome'] } }
	]
});
