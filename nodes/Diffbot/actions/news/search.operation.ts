import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { buildArticleQuery, needsArchive } from '../../dql';
import type { ArticleFilters } from '../../dql';
import { simplifyArticle, simplifyArticlesWithText } from '../../simplify';
import { runDql } from '../../transport';
import { clampInt, parseMaxCharacters } from '../../utils';

const show = { resource: ['news'], operation: ['search'] };

export const properties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['news'] } },
		options: [
			{
				name: 'Search',
				value: 'search',
				action: 'Search news articles in the knowledge graph',
				description: 'Search news articles in the Knowledge Graph',
			},
		],
		default: 'search',
	},
	{
		displayName: 'Add at least one filter: Mentions, Text or Title',
		name: 'filterNotice',
		type: 'notice',
		default: '',
		displayOptions: { show },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show },
		options: [
			{
				displayName: 'Language',
				name: 'language',
				type: 'string',
				default: '',
				description: 'Two-letter ISO 639-1 code, e.g. en',
			},
			{
				displayName: 'Mentions',
				name: 'mentions',
				type: 'string',
				default: '',
				description: 'Organization, person or topic the article mentions, e.g. Diffbot',
			},
			{
				displayName: 'Publisher',
				name: 'publisher',
				type: 'string',
				default: '',
				description: 'Name of the publishing site, e.g. TechCrunch',
			},
			{
				displayName: 'Since',
				name: 'since',
				type: 'string',
				default: '',
				description:
					'Earliest publish date in YYYY-MM-DD format, e.g. 2026-01-31. Without Since or Until, only about the last 6 months are searched.',
			},
			{
				displayName: 'Text',
				name: 'text',
				type: 'string',
				default: '',
				description: 'Words or phrase the article text contains, e.g. knowledge graph',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'Words or phrase the article title contains',
			},
			{
				displayName: 'Until',
				name: 'until',
				type: 'string',
				default: '',
				description:
					'Latest publish date in YYYY-MM-DD format, e.g. 2026-06-30. Without Since or Until, only about the last 6 months are searched.',
			},
		],
	},
	{
		displayName: 'Max Results',
		name: 'maxResults',
		type: 'number',
		required: true,
		typeOptions: { minValue: 1, maxValue: 50 },
		default: 10,
		displayOptions: { show },
		description: 'Max number of results to return',
	},
	{
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: true,
		displayOptions: { show },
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
				displayName: 'Include Full Text',
				name: 'includeFullText',
				type: 'boolean',
				default: false,
				description: 'Whether to include the full article text in simplified results',
			},
			{
				displayName: 'Max Characters',
				name: 'maxCharacters',
				type: 'number',
				default: 20000,
				description: 'Max characters of article text to return. 0 means no limit.',
			},
		],
	},
];

export async function execute(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const filters = this.getNodeParameter('filters', i, {}) as ArticleFilters;
	const maxResults = clampInt(this.getNodeParameter('maxResults', i, 10), 10, 1, 50);
	const simplify = this.getNodeParameter('simplify', i, true) as boolean;
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const query = buildArticleQuery(filters);
	const qs = needsArchive(filters) ? { searchArchive: 1 } : undefined;
	// No offset: Diffbot no longer supports `from` for Article queries
	const entities = await runDql.call(this, i, query, maxResults, 0, qs);
	if (!simplify) return entities;
	if (options.includeFullText !== true) return entities.map((e) => simplifyArticle(e, false, 0));
	return simplifyArticlesWithText(entities, parseMaxCharacters(options.maxCharacters));
}
