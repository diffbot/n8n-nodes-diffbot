import { describe, expect, it } from 'vitest';
import { DiffbotApi, applyDiffbotAuth } from '../credentials/DiffbotApi.credentials';

const creds = { apiToken: 'test-token' };

describe('applyDiffbotAuth', () => {
	it('adds qs.token for api and kg hosts and keeps existing qs', async () => {
		const a = await applyDiffbotAuth(creds, {
			url: 'https://api.diffbot.com/v3/analyze',
			qs: { url: 'x' },
		});
		expect(a.qs).toEqual({ url: 'x', token: 'test-token' });
		const k = await applyDiffbotAuth(creds, { url: 'https://kg.diffbot.com/kg/v3/dql' });
		expect(k.qs).toEqual({ token: 'test-token' });
	});

	it('adds a Bearer header for llm host and keeps existing headers', async () => {
		const r = await applyDiffbotAuth(creds, {
			url: 'https://llm.diffbot.com/api/v1/web_search',
			headers: { 'X-A': '1' },
		});
		expect(r.headers).toEqual({ 'X-A': '1', Authorization: 'Bearer test-token' });
		expect(r.qs).toBeUndefined();
	});

	it('never adds the token for other hosts or non-https', async () => {
		for (const url of [
			'https://evil.example.com/x',
			'http://api.diffbot.com/x',
			'https://diffbot.com.evil.com/x',
		]) {
			const r = await applyDiffbotAuth(creds, { url });
			expect(r.qs).toBeUndefined();
			expect(r.headers).toBeUndefined();
		}
	});

	it('works with baseURL and a relative url', async () => {
		const r = await applyDiffbotAuth(creds, {
			baseURL: 'https://api.diffbot.com',
			url: '/v4/account',
		});
		expect(r.qs).toEqual({ token: 'test-token' });
	});
});

describe('DiffbotApi credential', () => {
	const c = new DiffbotApi();
	it('has the expected identity and test request', () => {
		expect(c.name).toBe('diffbotApi');
		expect(c.properties[0].typeOptions?.password).toBe(true);
		expect(c.test.request.baseURL).toBe('https://api.diffbot.com');
		expect(c.test.request.url).toBe('/v4/account');
	});
});
