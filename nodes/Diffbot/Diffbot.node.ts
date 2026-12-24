import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { toNodeError } from './errors';
import * as knowledgeGraphQuery from './actions/knowledgeGraph/query.operation';
import * as llmAsk from './actions/llm/ask.operation';
import * as newsSearch from './actions/news/search.operation';
import * as organizationSearch from './actions/organization/search.operation';
import * as pageExtract from './actions/page/extract.operation';
import * as personSearch from './actions/person/search.operation';
import * as webSearch from './actions/web/search.operation';

type Handler = (this: IExecuteFunctions, itemIndex: number) => Promise<IDataObject[]>;

const ROUTER: Record<string, Record<string, Handler>> = {
	knowledgeGraph: { query: knowledgeGraphQuery.execute },
	llm: { ask: llmAsk.execute },
	news: { search: newsSearch.execute },
	organization: { search: organizationSearch.execute },
	page: { extract: pageExtract.execute },
	person: { search: personSearch.execute },
	web: { search: webSearch.execute },
};

export class Diffbot implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Diffbot',
		name: 'diffbot',
		icon: { light: 'file:../../icons/diffbot.svg', dark: 'file:../../icons/diffbot.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			"Search the web, extract pages, and query Diffbot's Knowledge Graph of companies, people, and news",
		defaults: { name: 'Diffbot' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'diffbotApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Knowledge Graph', value: 'knowledgeGraph' },
					{ name: 'LLM', value: 'llm' },
					{ name: 'News', value: 'news' },
					{ name: 'Organization', value: 'organization' },
					{ name: 'Page', value: 'page' },
					{ name: 'Person', value: 'person' },
					{ name: 'Web', value: 'web' },
				],
				default: 'web',
			},
			...webSearch.properties,
			...pageExtract.properties,
			...organizationSearch.properties,
			...personSearch.properties,
			...newsSearch.properties,
			...knowledgeGraphQuery.properties,
			...llmAsk.properties,
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const handler = ROUTER[resource]?.[operation];
				if (!handler) {
					throw new NodeOperationError(
						this.getNode(),
						`Unsupported operation "${operation}" for resource "${resource}"`,
						{ itemIndex: i },
					);
				}
				const results = await handler.call(this, i);
				for (const json of results) returnData.push({ json, pairedItem: { item: i } });
			} catch (error) {
				const nodeError = toNodeError(this.getNode(), error, i);
				if (this.continueOnFail()) {
					// Keep the description: it carries advice such as when to retry
					const { message, description } = nodeError;
					const error = description ? `${message}: ${description}` : message;
					returnData.push({ json: { error }, pairedItem: { item: i } });
					continue;
				}
				throw nodeError;
			}
		}
		return [returnData];
	}
}
