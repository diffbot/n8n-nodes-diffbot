import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { buildOrganizationQuery } from '../../dql';
import type { OrganizationFilters } from '../../dql';
import { simplifyOrganization } from '../../simplify';
import { runDql } from '../../transport';
import { clampInt } from '../../utils';

const show = { resource: ['organization'], operation: ['search'] };

export const properties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['organization'] } },
		options: [
			{
				name: 'Search',
				value: 'search',
				action: 'Search companies and organizations in the knowledge graph',
				description: 'Search companies and organizations in the Knowledge Graph',
			},
		],
		default: 'search',
	},
	{
		displayName: 'Add at least one filter: Name, Homepage, Industry, City or Country',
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
				description: 'City where the company is based, e.g. Austin',
			},
			{
				displayName: 'Country',
				name: 'country',
				type: 'string',
				default: '',
				description: 'Country where the company is based, e.g. United States',
			},
			{
				displayName: 'Homepage',
				name: 'homepage',
				type: 'string',
				default: '',
				description:
					'Company website or domain, e.g. diffbot.com. Prefer the domain over the name when you have both.',
			},
			{
				displayName: 'Industry',
				name: 'industry',
				type: 'string',
				default: '',
				description: 'Industry name, e.g. Software Companies',
			},
			{
				displayName: 'Max Employees',
				name: 'maxEmployees',
				type: 'number',
				default: 0,
				description: 'Maximum number of employees',
			},
			{
				displayName: 'Max Revenue',
				name: 'maxRevenue',
				type: 'number',
				default: 0,
				description: 'Maximum annual revenue in USD',
			},
			{
				displayName: 'Min Employees',
				name: 'minEmployees',
				type: 'number',
				default: 0,
				description: 'Minimum number of employees',
			},
			{
				displayName: 'Min Revenue',
				name: 'minRevenue',
				type: 'number',
				default: 0,
				description: 'Minimum annual revenue in USD',
			},
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'Company name, e.g. Diffbot',
			},
			{
				displayName: 'Public Only',
				name: 'publicOnly',
				type: 'boolean',
				default: false,
				description: 'Whether to return only publicly traded companies',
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
	const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
	const maxResults = clampInt(this.getNodeParameter('maxResults', i, 5), 5, 1, 50);
	const simplify = this.getNodeParameter('simplify', i, true) as boolean;
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const f: OrganizationFilters = { ...filters };
	// 0 is the UI default for the numeric filters and means "not set"
	for (const k of ['minEmployees', 'maxEmployees', 'minRevenue', 'maxRevenue'] as const) {
		if (!f[k]) delete f[k];
	}
	const query = buildOrganizationQuery(f);
	const entities = await runDql.call(
		this,
		i,
		query,
		maxResults,
		clampInt(options.offset, 0, 0, Number.MAX_SAFE_INTEGER),
	);
	return entities.map((e) => (simplify ? simplifyOrganization(e) : e));
}
