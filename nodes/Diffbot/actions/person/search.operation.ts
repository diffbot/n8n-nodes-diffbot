import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { buildPersonQuery } from '../../dql';
import type { PersonFilters } from '../../dql';
import { simplifyPerson } from '../../simplify';
import { runDql } from '../../transport';
import { clampInt } from '../../utils';

const show = { resource: ['person'], operation: ['search'] };

export const properties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['person'] } },
		options: [
			{
				name: 'Search',
				value: 'search',
				action: 'Search people in the knowledge graph',
				description: 'Search people in the Knowledge Graph',
			},
		],
		default: 'search',
	},
	{
		displayName: 'Add at least one filter: Name, Employer, Title, City or Country',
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
				displayName: 'City',
				name: 'city',
				type: 'string',
				default: '',
				description: 'City where the person is based, e.g. Austin',
			},
			{
				displayName: 'Country',
				name: 'country',
				type: 'string',
				default: '',
				description: 'Country where the person is based, e.g. United States',
			},
			{
				displayName: 'Employer',
				name: 'employer',
				type: 'string',
				default: '',
				description: 'Name of a company the person works or worked for, e.g. Diffbot',
			},
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'Full name of the person, e.g. Jane Smith',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'Job title, e.g. Chief Technology Officer',
			},
		],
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
				description: 'Number of results to skip, for paging',
			},
		],
	},
];

export async function execute(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const filters = this.getNodeParameter('filters', i, {}) as PersonFilters;
	const maxResults = clampInt(this.getNodeParameter('maxResults', i, 5), 5, 1, 50);
	const simplify = this.getNodeParameter('simplify', i, true) as boolean;
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const query = buildPersonQuery(filters);
	const entities = await runDql.call(
		this,
		i,
		query,
		maxResults,
		clampInt(options.offset, 0, 0, Number.MAX_SAFE_INTEGER),
	);
	return entities.map((e) => (simplify ? simplifyPerson(e) : e));
}
