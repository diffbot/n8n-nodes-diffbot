import { NodeOperationError } from 'n8n-workflow';
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { scrubSecrets, toDiffbotApiError } from '../../errors';
import { bodyOf, simplifyExtracted } from '../../simplify';
import { ENDPOINTS, diffbotRequest, getApiToken } from '../../transport';
import type { ExtractResponse } from '../../types';
import {
	DiffbotValidationError,
	clampInt,
	normalizeUrl,
	parseMaxCharacters,
	truncate,
} from '../../utils';

const show = { resource: ['page'], operation: ['extract'] };

/**
 * The page type becomes part of the request path, so only these values may be sent. n8n does not
 * check `options` values when they come from an expression.
 */
export const PAGE_TYPES = [
	'analyze',
	'article',
	'discussion',
	'event',
	'image',
	'job',
	'list',
	'product',
	'video',
];

export const properties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['page'] } },
		options: [
			{
				name: 'Extract',
				value: 'extract',
				action: 'Extract the content of a web page as JSON or markdown',
				description: 'Extract the content of a web page as JSON or Markdown',
			},
		],
		default: 'extract',
	},
	{
		displayName: 'URL',
		name: 'url',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show },
		description: 'Full URL of the page to extract, e.g. https://www.diffbot.com/company/',
	},
	{
		displayName: 'Page Type',
		name: 'pageType',
		type: 'options',
		required: true,
		options: [
			{ name: 'Article', value: 'article' },
			{ name: 'Auto-Detect', value: 'analyze' },
			{ name: 'Discussion', value: 'discussion' },
			{ name: 'Event', value: 'event' },
			{ name: 'Image', value: 'image' },
			{ name: 'Job', value: 'job' },
			{ name: 'List', value: 'list' },
			{ name: 'Product', value: 'product' },
			{ name: 'Video', value: 'video' },
		],
		default: 'analyze',
		displayOptions: { show },
		description: 'What kind of page this is. Auto-Detect works for most pages.',
	},
	{
		displayName: 'Output Format',
		name: 'outputFormat',
		type: 'options',
		required: true,
		options: [
			{ name: 'JSON', value: 'json' },
			{ name: 'Markdown', value: 'markdown' },
		],
		default: 'json',
		displayOptions: { show },
		description: 'Return structured JSON or clean Markdown text',
	},
	{
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: true,
		displayOptions: { show: { ...show, outputFormat: ['json'] } },
		description: 'Whether to return a simplified version of the response instead of the raw data',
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
				displayName: 'Fields',
				name: 'fields',
				type: 'string',
				default: '',
				description: 'Comma-separated extra fields to return, e.g. links,meta',
			},
			{
				displayName: 'Max Characters',
				name: 'maxCharacters',
				type: 'number',
				default: 20000,
				description: 'Max characters of page text to return. 0 means no limit.',
			},
			{
				displayName: 'Timeout (Ms)',
				name: 'timeout',
				type: 'number',
				default: 30000,
				description: 'How long Diffbot may spend loading the page, in milliseconds',
			},
		],
	},
];

/** Copy the requested optional fields (top-level in the response) onto the first result. */
function addFields(
	results: IDataObject[],
	fields: string,
	body: ExtractResponse,
	first: IDataObject,
): IDataObject[] {
	const extra: IDataObject = {};
	for (const name of fields.split(',').map((f) => f.trim())) {
		if (!name || name === 'objects' || name === '__proto__') continue;
		const value = body[name] ?? first[name];
		if (value !== undefined) extra[name] = value as IDataObject[string];
	}
	return results.map((r, index) => (index === 0 ? { ...extra, ...r } : r));
}

export async function execute(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const url = normalizeUrl(this.getNodeParameter('url', i, ''));
	const pageType = String(this.getNodeParameter('pageType', i, 'analyze'));
	if (!PAGE_TYPES.includes(pageType)) {
		throw new DiffbotValidationError(`Page Type must be one of: ${PAGE_TYPES.join(', ')}`);
	}
	const outputFormat = String(this.getNodeParameter('outputFormat', i, 'json'));
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const timeout = clampInt(options.timeout, 30000, 1000, 120000);
	const maxCharacters = parseMaxCharacters(options.maxCharacters);
	const fields = String(options.fields ?? '').trim();
	const markdown = outputFormat === 'markdown';

	const qs: IDataObject = { url, timeout };
	if (fields) qs.fields = fields;
	if (markdown) qs.mode = 'llm';

	const body = (await diffbotRequest.call(this, i, {
		method: 'GET',
		url: ENDPOINTS.extract(pageType),
		qs,
		timeout: timeout + 10000,
	})) as ExtractResponse;

	if (body?.errorCode !== undefined) {
		const code = Number(body.errorCode);
		const token = await getApiToken.call(this, i);
		const reason = scrubSecrets(String(body.error ?? 'unknown error'), token);
		// Authentication, rate limit and service errors read the same as their HTTP versions
		if (code === 401 || code === 403 || code === 429 || code >= 500) {
			throw toDiffbotApiError(
				this.getNode(),
				{ response: { status: code, data: { message: reason } } },
				i,
				token,
			);
		}
		throw new NodeOperationError(
			this.getNode(),
			`Diffbot could not extract the page: ${reason} (code ${body.errorCode})`,
			{
				itemIndex: i,
				description: 'Check that the URL is public and reachable, or choose another Page Type.',
			},
		);
	}
	const objects = body?.objects ?? [];
	const noContent = () =>
		new NodeOperationError(this.getNode(), 'Diffbot extracted no content from this URL', {
			itemIndex: i,
		});
	if (objects.length === 0) throw noContent();

	if (markdown) {
		if (!objects.some((obj) => bodyOf(obj) !== undefined)) throw noContent();
		const results = objects.map((obj) => {
			const t = truncate(bodyOf(obj) ?? '', maxCharacters);
			return {
				type: obj.type,
				title: obj.title,
				pageUrl: obj.pageUrl,
				markdown: t.text,
				truncated: t.truncated,
			};
		});
		return addFields(results, fields, body, objects[0]);
	}
	const simplify = this.getNodeParameter('simplify', i, true) as boolean;
	const results = objects.map((obj) => (simplify ? simplifyExtracted(obj, maxCharacters) : obj));
	return addFields(results, fields, body, objects[0]);
}
