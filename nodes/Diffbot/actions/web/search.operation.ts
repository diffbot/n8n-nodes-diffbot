import { NodeOperationError } from 'n8n-workflow';
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { ENDPOINTS, diffbotRequest, requireArray } from '../../transport';
import type { WebSearchResponse, WebSearchResult } from '../../types';
import { DiffbotValidationError, clampInt } from '../../utils';

const show = { resource: ['web'], operation: ['search'] };
const SNIPPET_LENGTHS = ['short', 'medium', 'long', 'full'];

export const properties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['web'] } },
		options: [
			{
				name: 'Search',
				value: 'search',
				action: 'Search the web and return ranked pages with snippets',
				description: 'Search the web and return ranked pages with snippets',
			},
		],
		default: 'search',
	},
	{
		displayName: 'Query',
		name: 'query',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show },
		description:
			'Search query in plain language, e.g. latest funding round for Diffbot. Supports operators such as site:example.com, after:2026-01-01 and before:2026-06-01.',
	},
	{
		displayName: 'Max Results',
		name: 'maxResults',
		type: 'number',
		required: true,
		typeOptions: { minValue: 1, maxValue: 50 },
		default: 5,
		displayOptions: { show },
		description: 'Max number of results to return',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show },
		options: [
			{
				displayName: 'Max Tokens',
				name: 'maxTokens',
				type: 'number',
				default: 0,
				description: 'Cap on the total size of the response in tokens. 0 means no cap.',
			},
			{
				displayName: 'Snippet Length',
				name: 'snippetLength',
				type: 'options',
				options: [
					{ name: 'Full', value: 'full' },
					{ name: 'Long', value: 'long' },
					{ name: 'Medium', value: 'medium' },
					{ name: 'Short', value: 'short' },
				],
				default: 'short',
				description: 'How much text to return for each result',
			},
		],
	},
];

export async function execute(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const query = String(this.getNodeParameter('query', i, '') ?? '').trim();
	if (!query)
		throw new NodeOperationError(this.getNode(), 'Query must not be empty', { itemIndex: i });
	const maxResults = clampInt(this.getNodeParameter('maxResults', i, 5), 5, 1, 50);
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const snippetLength = String(options.snippetLength ?? 'short');
	if (!SNIPPET_LENGTHS.includes(snippetLength)) {
		throw new DiffbotValidationError('Snippet Length must be short, medium, long or full');
	}
	const maxTokens = clampInt(options.maxTokens, 0, 0, Number.MAX_SAFE_INTEGER);

	const qs: IDataObject = {
		text: query,
		size: maxResults,
		snippetLength: snippetLength.toUpperCase(),
	};
	if (snippetLength === 'full') qs.rerank = 'none';
	if (maxTokens > 0) qs.maxTokens = maxTokens;

	const response = (await diffbotRequest.call(this, i, {
		method: 'GET',
		url: ENDPOINTS.webSearch,
		qs,
		timeout: 60_000,
	})) as WebSearchResponse;

	const results = await requireArray.call(this, i, response?.search_results, response);
	return (results as WebSearchResult[]).map((r) => ({
		title: r.title,
		pageUrl: r.pageUrl ?? r.url,
		content: r.content ?? r.snippet,
		date: r.date,
		score: r.score,
	}));
}
