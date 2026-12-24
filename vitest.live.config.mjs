import { defineConfig } from 'vitest/config';

// Live smoke test against the real Diffbot APIs. Uses quota; run with `pnpm test:live`.
export default defineConfig({
	test: {
		include: ['test/live/**/*.live.ts'],
		retry: 0,
		testTimeout: 120_000,
		provide: { diffbotToken: process.env.DIFFBOT_API_TOKEN ?? '' },
	},
});
