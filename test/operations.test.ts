import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { IDataObject } from 'n8n-workflow';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_TYPES } from '../nodes/Diffbot/actions/page/extract.operation';
import { Diffbot } from '../nodes/Diffbot/Diffbot.node';
import { ASK_STREAM } from './fixtures/askStream';
import dqlArticle from './fixtures/dql-article.json';
import dqlOrg from './fixtures/dql-organization.json';
import dqlPerson from './fixtures/dql-person.json';
import extractArticle from './fixtures/extract-article.json';
import extractError from './fixtures/extract-error.json';
import extractMarkdown from './fixtures/extract-markdown.json';
import webSearch from './fixtures/web-search.json';
import { createFake } from './helpers/fakeExecuteFunctions';

type Call = [
	string,
	Record<string, unknown> & { qs?: IDataObject; body?: IDataObject; headers?: IDataObject },
];

async function run(
	params: IDataObject | IDataObject[],
	responses: unknown[],
	extra: { items?: IDataObject[]; continueOnFail?: boolean } = {},
) {
	const { ctx, httpMock } = createFake({ params, responses, ...extra });
	const result = await new Diffbot().execute.call(ctx);
	return { out: result[0], calls: httpMock.mock.calls as unknown as Call[] };
}

describe('Web Search', () => {
	it('builds the request and maps results', async () => {
		const { out, calls } = await run(
			{
				resource: 'web',
				operation: 'search',
				query: 'diffbot',
				maxResults: 2,
				options: { snippetLength: 'long' },
			},
			[webSearch],
		);
		const opts = calls[0][1];
		expect(opts.method).toBe('GET');
		expect(opts.url).toBe('https://llm.diffbot.com/api/v1/web_search');
		expect(opts.qs).toEqual({ text: 'diffbot', size: 2, snippetLength: 'LONG' });
		expect(out).toHaveLength(2);
		expect(out[0].json).toEqual({
			title: 'Diffbot',
			pageUrl: 'https://www.diffbot.com/',
			content: 'Structured web data.',
			date: '2026-01-02',
			score: 0.9,
		});
		expect(out[0].pairedItem).toEqual({ item: 0 });
	});
	it('adds rerank for full snippets and maxTokens when set', async () => {
		const { calls } = await run(
			{
				resource: 'web',
				operation: 'search',
				query: 'q',
				maxResults: 1,
				options: { snippetLength: 'full', maxTokens: 500 },
			},
			[webSearch],
		);
		expect(calls[0][1].qs).toEqual({
			text: 'q',
			size: 1,
			snippetLength: 'FULL',
			rerank: 'none',
			maxTokens: 500,
		});
	});
});

describe('Web Search validation', () => {
	it('rejects an empty query without calling Diffbot', async () => {
		const { ctx, httpMock } = createFake({
			params: { resource: 'web', operation: 'search', query: '   ', maxResults: 5 },
			responses: [],
		});
		await expect(new Diffbot().execute.call(ctx)).rejects.toThrow(NodeOperationError);
		expect(httpMock).not.toHaveBeenCalled();
	});
});

describe('Page Extract', () => {
	const base = {
		resource: 'page',
		operation: 'extract',
		url: 'www.diffbot.com/company',
		pageType: 'analyze',
		outputFormat: 'json',
		simplify: true,
		options: {},
	};
	it('normalizes the url and simplifies json', async () => {
		const { out, calls } = await run(base, [extractArticle]);
		const opts = calls[0][1];
		expect(opts.url).toBe('https://api.diffbot.com/v3/analyze');
		expect(opts.qs).toEqual({ url: 'https://www.diffbot.com/company', timeout: 30000 });
		expect(opts.timeout).toBe(40000);
		expect(out[0].json.title).toBe('About Diffbot');
	});
	it('returns the raw object when simplify is off', async () => {
		const { out } = await run({ ...base, simplify: false }, [extractArticle]);
		expect(out[0].json.humanLanguage).toBe('en');
	});
	it('uses mode=llm for markdown and truncates', async () => {
		const { out, calls } = await run(
			{ ...base, outputFormat: 'markdown', options: { maxCharacters: 5 } },
			[extractMarkdown],
		);
		expect(calls[0][1].qs).toMatchObject({ mode: 'llm' });
		expect(out[0].json).toMatchObject({ markdown: '# Abo', truncated: true });
	});
	it('throws on errorCode and on empty objects', async () => {
		await expect(run(base, [extractError])).rejects.toThrow('Diffbot service error (status 500)');
		await expect(run(base, [{ errorCode: 500, error: 'x' }])).rejects.toBeInstanceOf(NodeApiError);
		await expect(run(base, [{ errorCode: 401 }])).rejects.toThrow('rejected the API token');
		await expect(run(base, [{ errorCode: 429 }])).rejects.toThrow('rate limit');
		await expect(run(base, [{ errorCode: 404, error: 'nope' }])).rejects.toBeInstanceOf(
			NodeOperationError,
		);
		await expect(run(base, [{ objects: [] }])).rejects.toThrow('extracted no content');
	});
	it.each([
		'../v4/account',
		'%2e%2e/v4/account',
		'..%2fv4/account',
		'../v4/crawl?name=x&delete=1',
		'analyze?x=1',
		'',
	])('rejects page type %j without any HTTP call', async (pageType) => {
		const { ctx, httpMock } = createFake({ params: { ...base, pageType } });
		await expect(new Diffbot().execute.call(ctx)).rejects.toThrow('Page Type must be one of');
		expect(httpMock).not.toHaveBeenCalled();
	});
	it.each(PAGE_TYPES)('accepts page type %s', async (pageType) => {
		const { calls } = await run({ ...base, pageType }, [extractArticle]);
		expect(calls[0][1].url).toBe(`https://api.diffbot.com/v3/${pageType}`);
	});
	it('reads the body from content in markdown and simplified JSON', async () => {
		const response = { objects: [{ type: 'article', content: 'Body', markdown: '', text: '' }] };
		const md = await run({ ...base, outputFormat: 'markdown' }, [response]);
		expect(md.out[0].json).toMatchObject({ markdown: 'Body', truncated: false });
		const json = await run(base, [response]);
		expect(json.out[0].json).toMatchObject({ text: 'Body', truncated: false });
	});
	it('throws when markdown output has no body', async () => {
		await expect(
			run({ ...base, outputFormat: 'markdown' }, [{ objects: [{ type: 'article' }] }]),
		).rejects.toThrow('extracted no content');
	});
	it.each([
		['json', true],
		['json', false],
		['markdown', true],
	])('returns requested fields (%s, simplify %s)', async (outputFormat, simplify) => {
		const links = ['https://example.com/a'];
		const response = { links, objects: [{ content: 'a' }, { content: 'b' }] };
		const { out } = await run({ ...base, outputFormat, simplify, options: { fields: 'links' } }, [
			response,
		]);
		expect(out[0].json.links).toEqual(links);
		expect(out[1].json.links).toBeUndefined();
	});
	it.each([
		[-10000, 1000],
		[0, 1000],
		[1e9, 120000],
		['', 30000],
		['abc', 30000],
		[1500.9, 1500],
	])('clamps timeout %j to %i', async (timeout, expected) => {
		const { calls } = await run({ ...base, options: { timeout } }, [extractArticle]);
		expect(calls[0][1].qs?.timeout).toBe(expected);
		expect(calls[0][1].timeout).toBe(expected + 10000);
	});
});

describe('numeric bounds', () => {
	const operations: Array<[string, IDataObject, unknown, number]> = [
		['web', { operation: 'search', query: 'q' }, webSearch, 5],
		['organization', { operation: 'search', filters: { name: 'x' } }, dqlOrg, 5],
		['person', { operation: 'search', filters: { name: 'x' } }, dqlPerson, 5],
		['news', { operation: 'search', filters: { mentions: 'x' } }, dqlArticle, 10],
		['knowledgeGraph', { operation: 'query', query: 'type:Organization' }, dqlOrg, 10],
	];
	describe.each(operations)('%s', (resource, params, response, fallback) => {
		it.each([
			[-1, 1],
			[0, 1],
			[2.5, 2],
			[1e6, 50],
			['', undefined],
			['abc', undefined],
		])('maxResults %j', async (maxResults, expected) => {
			const { calls } = await run({ resource, ...params, maxResults }, [response]);
			const size = calls[0][1].body?.size ?? calls[0][1].qs?.size;
			expect(size).toBe(expected ?? fallback);
		});
	});

	it.each([
		[-5, undefined],
		['', undefined],
		['abc', undefined],
		[0.5, undefined],
		[2.7, 2],
	])('offset %j', async (offset, from) => {
		const { calls } = await run(
			{
				resource: 'person',
				operation: 'search',
				filters: { name: 'x' },
				options: { offset },
			},
			[dqlPerson],
		);
		expect(calls[0][1].body?.from).toBe(from);
	});

	it.each([
		[-1, undefined],
		['abc', undefined],
		[10.9, 10],
	])('maxTokens %j', async (maxTokens, expected) => {
		const { calls } = await run(
			{ resource: 'web', operation: 'search', query: 'q', options: { maxTokens } },
			[webSearch],
		);
		expect(calls[0][1].qs?.maxTokens).toBe(expected);
	});

	it('rejects an unknown snippet length', async () => {
		await expect(
			run(
				{ resource: 'web', operation: 'search', query: 'q', options: { snippetLength: 'x' } },
				[],
			),
		).rejects.toThrow('Snippet Length');
	});
});

describe('malformed responses', () => {
	const operations: IDataObject[] = [
		{ resource: 'web', operation: 'search', query: 'q' },
		{ resource: 'knowledgeGraph', operation: 'query', query: 'type:Organization' },
	];
	describe.each(operations)('$resource', (params) => {
		it('throws on an errors body and on HTML', async () => {
			const errors = run(params, [{ errors: ['Bad query test-token'] }]);
			await expect(errors).rejects.toBeInstanceOf(NodeApiError);
			await expect(errors).rejects.toMatchObject({ description: 'Bad query ***' });
			await expect(run(params, ['<html>oops</html>'])).rejects.toThrow('unexpected response');
		});
	});
	it('treats empty lists as zero items', async () => {
		expect((await run(operations[0], [{ search_results: [] }])).out).toEqual([]);
		expect((await run(operations[1], [{ data: [] }])).out).toEqual([]);
	});
	it('skips null rows and entities', async () => {
		const { out } = await run(operations[1], [{ data: [null, { entity: null }, dqlOrg.data[0]] }]);
		expect(out).toHaveLength(1);
	});
});

describe('News Search', () => {
	const params = { resource: 'news', operation: 'search', filters: { mentions: 'x' } };
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-24T00:00:00Z'));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it.each([
		[{ since: '2024-01-01' }, { searchArchive: 1 }],
		[{ until: '2024-01-01' }, { searchArchive: 1 }],
		[{ since: '2026-12-01' }, undefined],
		[{ since: '2026-08-01', until: '2026-12-01' }, undefined],
		[{}, undefined],
	])('%j sends qs %j', async (dates, qs) => {
		const { calls } = await run({ ...params, filters: { mentions: 'x', ...dates } }, [dqlArticle]);
		expect(calls[0][1].qs).toEqual(qs);
	});

	it('never sends an offset', async () => {
		const { calls } = await run({ ...params, options: { offset: 10 } }, [dqlArticle]);
		expect(calls[0][1].body).not.toHaveProperty('from');
	});

	it('keeps the full text of 50 long articles within budget', async () => {
		const data = Array.from({ length: 50 }, () => ({
			entity: { type: 'Article', text: 'a'.repeat(30000) },
		}));
		const { out } = await run(
			{ ...params, maxResults: 50, options: { includeFullText: true, maxCharacters: 0 } },
			[{ data }],
		);
		const lengths = out.map((o) => String(o.json.text).length);
		expect(lengths.reduce((a, b) => a + b)).toBe(100000);
		expect(Math.min(...lengths)).toBe(2000);
	});

	it('uses the default cap for negative Max Characters', async () => {
		const data = [{ entity: { text: 'a'.repeat(30000) } }];
		const { out } = await run(
			{ ...params, options: { includeFullText: true, maxCharacters: -1 } },
			[{ data }],
		);
		expect(String(out[0].json.text)).toHaveLength(20000);
	});
});

describe('Knowledge Graph searches', () => {
	it('Organization Search', async () => {
		const p = {
			resource: 'organization',
			operation: 'search',
			filters: { name: 'Diffbot' },
			maxResults: 5,
			simplify: true,
			options: {},
		};
		const { out, calls } = await run(p, [dqlOrg]);
		expect(calls[0][1].url).toBe('https://kg.diffbot.com/kg/v3/dql');
		expect(calls[0][1].method).toBe('POST');
		expect(calls[0][1].body).toEqual({ query: 'type:Organization name:"Diffbot"', size: 5 });
		expect(out[0].json.name).toBe('Diffbot');
		const raw = await run({ ...p, simplify: false, options: { offset: 10 } }, [dqlOrg]);
		expect(raw.calls[0][1].body).toMatchObject({ from: 10 });
		expect(raw.out[0].json.type).toBe('Organization');
	});
	it('Person Search', async () => {
		const { out, calls } = await run(
			{
				resource: 'person',
				operation: 'search',
				filters: { employer: 'Diffbot' },
				maxResults: 3,
				simplify: true,
				options: {},
			},
			[dqlPerson],
		);
		expect(calls[0][1].body).toEqual({
			query: 'type:Person employments.employer.name:"Diffbot"',
			size: 3,
		});
		expect(out[0].json.title).toBe('CTO');
	});
	it('News Search', async () => {
		const { out, calls } = await run(
			{
				resource: 'news',
				operation: 'search',
				filters: { mentions: 'Diffbot' },
				maxResults: 10,
				simplify: true,
				options: { includeFullText: true },
			},
			[dqlArticle],
		);
		expect(calls[0][1].body).toEqual({
			query: 'type:Article tags.label:"Diffbot" sortBy:date',
			size: 10,
		});
		expect(out[0].json.text).toBe('Full article text goes here.');
	});
	it('DQL Query passes the trimmed query', async () => {
		const { calls } = await run(
			{
				resource: 'knowledgeGraph',
				operation: 'query',
				query: '  type:Organization name:"X"  ',
				maxResults: 10,
				simplify: true,
				options: {},
			},
			[dqlOrg],
		);
		expect(calls[0][1].body).toEqual({ query: 'type:Organization name:"X"', size: 10 });
	});
});

describe('LLM Ask', () => {
	const base = {
		resource: 'llm',
		operation: 'ask',
		question: 'Who is Diffbot?',
		responseFormat: 'text',
		options: { systemPrompt: 'Be brief' },
	};
	it('returns text answers', async () => {
		const { out, calls } = await run(base, [ASK_STREAM]);
		const opts = calls[0][1];
		expect(opts.encoding).toBe('text');
		expect(opts.json).toBe(false);
		expect(opts.body).toMatchObject({
			model: 'diffbot-small-xl',
			stream: true,
			messages: [
				{ role: 'system', content: 'Be brief' },
				{ role: 'user', content: 'Who is Diffbot?' },
			],
		});
		expect(out[0].json).toEqual({ answer: 'Diffbot is a Knowledge Graph company.' });
	});
	it('returns JSON answers with a schema', async () => {
		const stream = `data: ${JSON.stringify({ choices: [{ delta: { content: '{"answer":"x"}' } }] })}\n\ndata: [DONE]\n`;
		const schema = '{"type":"object"}';
		const { out, calls } = await run({ ...base, responseFormat: 'json', jsonSchema: schema }, [
			stream,
		]);
		expect((calls[0][1].body as IDataObject).response_format).toEqual({
			type: 'json_schema',
			json_schema: { name: 'response', schema: { type: 'object' } },
		});
		expect(out[0].json).toEqual({ answer: '{"answer":"x"}', json: { answer: 'x' } });
	});
	const chunk = (content: string, finish_reason?: string) =>
		`data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
	const call = '{"name":"search","arguments":{}}';

	it('fails on an error event, with or without partial text', async () => {
		const error = 'event: error\ndata: {"message":"model overloaded"}\n\n';
		for (const stream of [error, chunk('Partial') + error]) {
			await expect(run(base, [stream])).rejects.toMatchObject({
				description: 'model overloaded',
			});
		}
	});
	it('flags a cut-off text answer and fails a cut-off JSON answer', async () => {
		const stream = chunk('{"a":1}', 'length');
		expect((await run(base, [stream])).out[0].json).toEqual({ answer: '{"a":1}', truncated: true });
		await expect(run({ ...base, responseFormat: 'json' }, [stream])).rejects.toThrow('cut off');
	});
	it('does not return an unclosed think block', async () => {
		await expect(run(base, [chunk('<think>reasoning')])).rejects.toThrow('empty answer');
	});
	it('rejects a function call in text and JSON mode', async () => {
		for (const responseFormat of ['text', 'json']) {
			await expect(run({ ...base, responseFormat }, [chunk(call)])).rejects.toThrow(
				'function call',
			);
		}
	});
	it('accepts name and arguments when the schema declares them', async () => {
		const jsonSchema = { type: 'object', properties: { name: {}, arguments: {} } };
		const { out } = await run({ ...base, responseFormat: 'json', jsonSchema }, [chunk(call)]);
		expect(out[0].json.json).toEqual({ name: 'search', arguments: {} });
	});
	it('rejects invalid schema JSON and empty answers', async () => {
		await expect(
			run({ ...base, responseFormat: 'json', jsonSchema: '{bad' }, [ASK_STREAM]),
		).rejects.toThrow('not valid JSON');
		await expect(run(base, ['data: [DONE]\n'])).rejects.toThrow('empty answer');
	});
});

describe('multiple items and errors', () => {
	const params = { resource: 'web', operation: 'search', query: 'q', maxResults: 1, options: {} };
	it('keeps pairedItem indices', async () => {
		const { out } = await run(params, [webSearch, webSearch], { items: [{}, {}] });
		expect(out.map((o) => (o.pairedItem as { item: number }).item)).toEqual([0, 0, 1, 1]);
	});
	it('continueOnFail captures the error per item', async () => {
		const { out } = await run(
			params,
			[Object.assign(new Error('x'), { response: { status: 500 } }), webSearch],
			{
				items: [{}, {}],
				continueOnFail: true,
			},
		);
		expect(out[0].json.error).toBe('Diffbot service error (status 500): Try again later. x');
		expect(out[0].pairedItem).toEqual({ item: 0 });
		expect(out).toHaveLength(3);
	});
	it('keeps the retry advice with continueOnFail', async () => {
		const limited = Object.assign(new Error('x'), {
			response: { status: 429, headers: { 'retry-after': '30' } },
		});
		const { out } = await run(params, [limited], { continueOnFail: true });
		expect(out[0].json.error).toContain('Retry after 30 seconds.');
	});
	it('throws a NodeApiError otherwise', async () => {
		await expect(
			run(params, [Object.assign(new Error('x'), { response: { status: 401 } })]),
		).rejects.toBeInstanceOf(NodeApiError);
	});
});
