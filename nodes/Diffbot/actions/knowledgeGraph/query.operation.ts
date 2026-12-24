import { NodeOperationError } from 'n8n-workflow';
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { simplifyEntity } from '../../simplify';
import { runDql } from '../../transport';
import { clampInt } from '../../utils';

const show = { resource: ['knowledgeGraph'], operation: ['query'] };

export const properties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['knowledgeGraph'] } },
		options: [
			{
				name: 'Query',
				value: 'query',
				action: 'Run a DQL query against the knowledge graph',
				description: 'Run a DQL query against the Knowledge Graph',
			},
		],
		default: 'query',
	},
	{
		displayName: 'Query',
		name: 'query',
		type: 'string',
		required: true,
		typeOptions: { rows: 3 },
		default: '',
		displayOptions: { show },
		description:
			'Diffbot Query Language (DQL) query. Examples: type:Organization categories.name:"Software Companies" location.city.name:"Austin"; type:Person employments.employer.name:"Diffbot"; type:Article tags.label:"Diffbot" sortBy:date. Prefer the Organization, Person or News search operations for AI agents.',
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
				displayName: 'Offset',
				name: 'offset',
				type: 'number',
				default: 0,
				description:
					'Number of results to skip, for paging. Diffbot no longer supports this for type:Article queries.',
			},
		],
	},
];

export async function execute(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const query = String(this.getNodeParameter('query', i, '') ?? '').trim();
	if (!query)
		throw new NodeOperationError(this.getNode(), 'Query must not be empty', { itemIndex: i });
	const maxResults = clampInt(this.getNodeParameter('maxResults', i, 10), 10, 1, 50);
	const simplify = this.getNodeParameter('simplify', i, true) as boolean;
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const entities = await runDql.call(
		this,
		i,
		query,
		maxResults,
		clampInt(options.offset, 0, 0, Number.MAX_SAFE_INTEGER),
	);
	return entities.map((e) => (simplify ? simplifyEntity(e) : e));
}
