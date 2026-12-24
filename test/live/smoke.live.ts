/**
 * Live smoke test: 7 API calls, one per test. Uses real quota. Run with
 * `DIFFBOT_API_TOKEN=... pnpm test:live`.
 */
import type { IDataObject } from 'n8n-workflow';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { Diffbot } from '../../nodes/Diffbot/Diffbot.node';
import { createLive } from './liveExecuteFunctions';

declare module 'vitest' {
	export interface ProvidedContext {
		diffbotToken: string;
	}
}

const token = inject('diffbotToken').trim();
const PAGE = 'https://www.diffbot.com/company/';

async function run(params: IDataObject): Promise<IDataObject[]> {
	const [items] = await new Diffbot().execute.call(createLive(token, params));
	return items.map((item) => item.json);
}

const filled = (value: unknown) => typeof value === 'string' && value.trim() !== '';

describe('Diffbot live smoke', () => {
	beforeAll(() => {
		if (!token) throw new Error('DIFFBOT_API_TOKEN is not set');
	});

	it('Web Search', async () => {
		const out = await run({
			resource: 'web',
			operation: 'search',
			query: 'diffbot',
			maxResults: 3,
		});
		expect(
			out.some((r) => filled(r.title) && filled(r.pageUrl) && filled(r.content)),
			'a result with title, pageUrl and content',
		).toBe(true);
	});

	it('Page Extract as Markdown', async () => {
		const [page] = await run({
			resource: 'page',
			operation: 'extract',
			url: PAGE,
			outputFormat: 'markdown',
		});
		expect(String(page.markdown).length).toBeGreaterThan(200);
	});

	it('Page Extract as JSON', async () => {
		const [page] = await run({ resource: 'page', operation: 'extract', url: PAGE });
		expect(String(page.text ?? '').length).toBeGreaterThan(200);
	});

	it('Organization Search', async () => {
		const out = await run({
			resource: 'organization',
			operation: 'search',
			filters: { industry: 'Software Companies', country: 'United States' },
			maxResults: 3,
		});
		expect(out.length).toBeGreaterThan(0);
		expect(filled(out[0].name)).toBe(true);
		expect((out[0].industries as string[] | undefined)?.length).toBeGreaterThan(0);
	});

	it('Person Search', async () => {
		const out = await run({
			resource: 'person',
			operation: 'search',
			filters: { employer: 'Diffbot', title: 'Software Engineer' },
		});
		expect(out.some((p) => filled(p.name) && filled(p.employer))).toBe(true);
	});

	it('News Search in the archive', async () => {
		const date = new Date();
		date.setUTCFullYear(date.getUTCFullYear() - 2);
		const until = date.toISOString().slice(0, 10);
		const out = await run({
			resource: 'news',
			operation: 'search',
			filters: { mentions: 'Google', until },
			maxResults: 5,
		});
		expect(out.length).toBeGreaterThan(0);
		for (const article of out) {
			expect(filled(article.date)).toBe(true);
			expect(String(article.date).slice(0, 10) <= until).toBe(true);
		}
	});

	it('LLM Ask', async () => {
		const [reply] = await run({
			resource: 'llm',
			operation: 'ask',
			question: 'Who founded Diffbot?',
		});
		expect(filled(reply.answer)).toBe(true);
		expect(reply.answer).not.toContain('<think>');
	});
});
