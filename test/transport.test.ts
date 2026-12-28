import { NodeApiError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { scrubSecrets, toDiffbotApiError } from '../nodes/Diffbot/errors';
import { diffbotRequest } from '../nodes/Diffbot/transport';
import { createFake, NODE } from './helpers/fakeExecuteFunctions';

describe('scrubSecrets', () => {
	it('removes query tokens, bearer tokens and JSON tokens', () => {
		expect(scrubSecrets('GET https://a.diffbot.com/x?token=abc&url=1')).toBe(
			'GET https://a.diffbot.com/x?token=***&url=1',
		);
		expect(scrubSecrets('Authorization: Bearer abc.def')).toBe('Authorization: Bearer ***');
		expect(scrubSecrets('{"token": "abc"}')).toBe('{"token": "***"}');
	});
});

describe('toDiffbotApiError', () => {
	const mk = (status: number, extra: Record<string, unknown> = {}) =>
		toDiffbotApiError(NODE, { response: { status, data: { message: 'boom' }, ...extra } }, 0);

	it('maps 401 and 403', () => {
		for (const s of [401, 403]) {
			const e = mk(s);
			expect(e.message).toBe('Diffbot rejected the API token');
			expect(e.description).toContain('app.diffbot.com');
		}
	});
	it('maps 404', () => {
		expect(mk(404).message).toBe('Diffbot could not find the requested resource');
	});
	it('maps 429 with retry-after', () => {
		const e = mk(429, { headers: { 'retry-after': '30' } });
		expect(e.message).toBe('Diffbot rate limit reached');
		expect(e.description).toContain('30 seconds');
		expect(e.description).toContain('Retry On Fail');
	});
	it('maps 5xx', () => {
		expect(mk(503).message).toBe('Diffbot service error (status 503)');
	});
	it('maps unreachable', () => {
		expect(toDiffbotApiError(NODE, new Error('ECONNRESET'), 0).message).toBe(
			'Could not reach Diffbot',
		);
	});
	it('keeps "Could not reach" for network errors only', () => {
		expect(toDiffbotApiError(NODE, new Error('something else'), 0).message).toBe(
			'Diffbot request failed',
		);
		const coded = Object.assign(new Error('x'), { cause: { code: 'ENOTFOUND' } });
		expect(toDiffbotApiError(NODE, coded, 0).message).toBe('Could not reach Diffbot');
	});
	it('reads an errors[] body', () => {
		const e = toDiffbotApiError(
			NODE,
			{ response: { status: 400, data: { errors: ['Invalid query'] } } },
			0,
		);
		expect(e.description).toBe('Invalid query');
	});
	it('never leaks the token', () => {
		const input = Object.assign(
			new Error('failed https://api.diffbot.com/v3/analyze?token=test-token&url=x'),
			{
				httpCode: '401',
				cause: {
					config: { qs: { token: 'test-token' }, url: 'https://api.diffbot.com/v3/analyze' },
				},
			},
		);
		const err = toDiffbotApiError(NODE, input, 0);
		expect(err).toBeInstanceOf(NodeApiError);
		expect(
			JSON.stringify({ m: err.message, d: err.description, c: err.cause, ctx: err.context }),
		).not.toContain('test-token');
		expect(err.httpCode).toBe('401');
	});
});

describe('diffbotRequest', () => {
	const get = { method: 'GET' as const, url: 'https://api.diffbot.com/x' };
	it.each([null, ''])('reports a missing credential (%j) without a request', async (apiToken) => {
		const { ctx, httpMock } = createFake({ params: {}, apiToken });
		await expect(diffbotRequest.call(ctx, 0, get)).rejects.toThrow('credential is missing');
		expect(httpMock).not.toHaveBeenCalled();
	});
	it('removes the literal token from error text', async () => {
		const literal = '0123456789abcdef';
		const failure = Object.assign(new Error('x'), {
			response: { status: 400, data: { message: `bad ${literal} token%3D${literal}` } },
		});
		const { ctx } = createFake({ params: {}, responses: [failure], apiToken: literal });
		await expect(diffbotRequest.call(ctx, 0, get)).rejects.toMatchObject({
			description: 'bad *** token%3D***',
		});
	});
	it('sets client headers and uses the diffbotApi credential', async () => {
		const { ctx, httpMock } = createFake({ params: {}, responses: [{ ok: true }] });
		const out = await diffbotRequest.call(ctx, 0, {
			method: 'GET',
			url: 'https://api.diffbot.com/x',
		});
		expect(out).toEqual({ ok: true });
		const [cred, opts] = httpMock.mock.calls[0] as [string, { headers: Record<string, string> }];
		expect(cred).toBe('diffbotApi');
		expect(opts.headers['User-Agent']).toMatch(/^n8n-nodes-diffbot\//);
		expect(opts.headers['X-Client-Source']).toBe('n8n');
	});
});
