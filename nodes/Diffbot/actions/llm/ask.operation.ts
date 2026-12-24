import { NodeOperationError } from 'n8n-workflow';
import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { toBadResponseError } from '../../errors';
import {
	extractJson,
	isFunctionCallLeak,
	parseWholeJson,
	readChatResponse,
	stripThink,
} from '../../sse';
import { ENDPOINTS, diffbotRequest, getApiToken } from '../../transport';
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
	let schema: IDataObject | undefined;
	if (json) {
		schema = parseJsonParam(this.getNodeParameter('jsonSchema', i, '{}'));
		body.response_format = {
			type: 'json_schema',
			json_schema: { name: 'response', schema },
		};
	}

	const raw = await diffbotRequest.call(this, i, {
		method: 'POST',
		url: ENDPOINTS.ask,
		json: false,
		encoding: 'text',
		headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
		body,
		timeout: 120_000,
	});

	const reply = readChatResponse(raw);
	if (reply.error !== undefined) {
		const token = await getApiToken.call(this, i);
		throw toBadResponseError(
			this.getNode(),
			{ message: reply.error },
			i,
			token,
			'Diffbot reported an error while answering',
		);
	}
	const fail = (message: string) =>
		new NodeOperationError(this.getNode(), message, { itemIndex: i });
	const text = stripThink(reply.content);
	const truncated = reply.finishReason === 'length';
	if (!text) throw fail('Diffbot returned an empty answer');
	if (json && truncated) throw fail('Diffbot cut off the answer before the JSON was complete');

	const parsed = json ? extractJson(text) : parseWholeJson(text);
	if (isFunctionCallLeak(parsed, schema)) {
		throw fail('Diffbot returned a function call instead of an answer');
	}
	if (json) return [{ answer: text, json: parsed as IDataObject }];
	return [truncated ? { answer: text, truncated } : { answer: text }];
}
