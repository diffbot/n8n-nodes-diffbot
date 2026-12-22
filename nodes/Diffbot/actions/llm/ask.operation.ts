import { NodeOperationError } from 'n8n-workflow';
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { collectSseContent, extractJson, isFunctionCallLeak, stripThink } from '../../sse';
import { ENDPOINTS, diffbotRequest } from '../../transport';
import { parseJsonParam } from '../../utils';

const show = { resource: ['llm'], operation: ['ask'] };

export const properties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['llm'] } },
		options: [
			{
				name: 'Ask',
				value: 'ask',
				action: 'Ask a question and get a grounded answer',
				description:
					"Get a grounded answer to a question from Diffbot's LLM, using live web and Knowledge Graph data",
			},
		],
		default: 'ask',
	},
	{
		displayName: 'Question',
		name: 'question',
		type: 'string',
		required: true,
		typeOptions: { rows: 3 },
		default: '',
		displayOptions: { show },
		description:
			"Question to answer using live web and Knowledge Graph data, e.g. Who are Diffbot's main competitors?",
	},
	{
		displayName: 'Response Format',
		name: 'responseFormat',
		type: 'options',
		required: true,
		options: [
			{ name: 'JSON', value: 'json' },
			{ name: 'Text', value: 'text' },
		],
		default: 'text',
		displayOptions: { show },
		description: 'Return a plain text answer or JSON that follows a schema',
	},
	{
		displayName: 'JSON Schema',
		name: 'jsonSchema',
		type: 'json',
		required: true,
		default:
			'{\n  "type": "object",\n  "properties": {\n    "answer": { "type": "string" }\n  }\n}',
		displayOptions: { show: { ...show, responseFormat: ['json'] } },
		description: 'JSON Schema the answer must follow',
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
				displayName: 'System Prompt',
				name: 'systemPrompt',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				description: 'Instructions that shape the answer, e.g. answer in one paragraph',
			},
		],
	},
];

export async function execute(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const question = String(this.getNodeParameter('question', i, '') ?? '').trim();
	if (!question)
		throw new NodeOperationError(this.getNode(), 'Question must not be empty', { itemIndex: i });
	const responseFormat = String(this.getNodeParameter('responseFormat', i, 'text'));
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const systemPrompt = String(options.systemPrompt ?? '').trim();

	const messages: IDataObject[] = [];
	if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
	messages.push({ role: 'user', content: question });
	const body: IDataObject = { model: 'diffbot-small-xl', messages, stream: true };
	const json = responseFormat === 'json';
	if (json) {
		body.response_format = {
			type: 'json_schema',
			json_schema: {
				name: 'response',
				schema: parseJsonParam(this.getNodeParameter('jsonSchema', i, '{}')),
			},
		};
	}

	const raw = await diffbotRequest.call(this, i, {
		method: 'POST',
		url: ENDPOINTS.ask,
		json: false,
		encoding: 'text',
		headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
		body,
	});

	const text = stripThink(collectSseContent(raw));
	if (!text)
		throw new NodeOperationError(this.getNode(), 'Diffbot returned an empty answer', {
			itemIndex: i,
		});
	if (!json) return [{ answer: text }];
	const parsed = extractJson(text);
	if (isFunctionCallLeak(parsed)) {
		throw new NodeOperationError(
			this.getNode(),
			'Diffbot returned a function call instead of an answer',
			{ itemIndex: i },
		);
	}
	return [{ answer: text, json: parsed as IDataObject }];
}
