import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { IDataObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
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
		await expect(run(base, [extractError])).rejects.toBeInstanceOf(NodeOperationError);
		await expect(run(base, [{ objects: [] }])).rejects.toThrow('extracted no content');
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
		expect(out[0].json.error).toBe('Diffbot service error (status 500)');
		expect(out[0].pairedItem).toEqual({ item: 0 });
		expect(out).toHaveLength(3);
	});
	it('throws a NodeApiError otherwise', async () => {
		await expect(
			run(params, [Object.assign(new Error('x'), { response: { status: 401 } })]),
		).rejects.toBeInstanceOf(NodeApiError);
	});
});
