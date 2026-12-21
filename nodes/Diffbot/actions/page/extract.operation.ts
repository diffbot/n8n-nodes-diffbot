import { NodeOperationError } from 'n8n-workflow';
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { scrubSecrets } from '../../errors';
import { simplifyExtracted } from '../../simplify';
import { ENDPOINTS, diffbotRequest } from '../../transport';
import type { ExtractResponse } from '../../types';
import { normalizeUrl, toNumber, truncate } from '../../utils';

const show = { resource: ['page'], operation: ['extract'] };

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

export async function execute(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const url = normalizeUrl(this.getNodeParameter('url', i, ''));
	const pageType = String(this.getNodeParameter('pageType', i, 'analyze'));
	const outputFormat = String(this.getNodeParameter('outputFormat', i, 'json'));
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const timeout = toNumber(options.timeout, 30000);
	const maxCharacters = toNumber(options.maxCharacters, 20000);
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
		throw new NodeOperationError(
			this.getNode(),
			scrubSecrets(
				`Diffbot could not extract the page: ${String(body.error ?? 'unknown error')} (code ${body.errorCode})`,
			),
			{
				itemIndex: i,
				description: 'Check that the URL is public and reachable, or choose another Page Type.',
			},
		);
	}
	const objects = body?.objects ?? [];
	if (objects.length === 0) {
		throw new NodeOperationError(this.getNode(), 'Diffbot extracted no content from this URL', {
			itemIndex: i,
		});
	}

	if (markdown) {
		return objects.map((obj) => {
			// The field holding Markdown for mode=llm must be verified during manual QA.
			const raw = [obj.markdown, obj.text].find((v) => typeof v === 'string') as string | undefined;
			const t = truncate(raw ?? '', maxCharacters);
			return {
				type: obj.type,
				title: obj.title,
				pageUrl: obj.pageUrl,
				markdown: t.text,
				truncated: t.truncated,
			};
		});
	}
	const simplify = this.getNodeParameter('simplify', i, true) as boolean;
	return objects.map((obj) => (simplify ? simplifyExtracted(obj, maxCharacters) : obj));
}
