import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { toBadResponseError, toDiffbotApiError } from './errors';
import type { DqlResponse } from './types';
import { USER_AGENT } from './version';

export const API_BASE = 'https://api.diffbot.com';
export const KG_BASE = 'https://kg.diffbot.com';
export const LLM_BASE = 'https://llm.diffbot.com';
export const ENDPOINTS = {
	extract: (api: string) => `${API_BASE}/v3/${api}`,
	dql: `${KG_BASE}/kg/v3/dql`,
	webSearch: `${LLM_BASE}/api/v1/web_search`,
	ask: `${LLM_BASE}/rag/v1/chat/completions`,
};
export const CREDENTIAL_NAME = 'diffbotApi';

export const DQL_TIMEOUT_MS = 60_000;

/** The configured API token. Fails with a clear message when the credential is missing. */
export async function getApiToken(this: IExecuteFunctions, itemIndex: number): Promise<string> {
	let token = '';
	try {
		const credentials = await this.getCredentials(CREDENTIAL_NAME, itemIndex);
		token = String(credentials?.apiToken ?? '').trim();
	} catch {
		// reported below
	}
	if (!token) {
		throw new NodeOperationError(this.getNode(), 'Diffbot API credential is missing', {
			itemIndex,
			description: 'Select a Diffbot API credential that contains your API token.',
		});
	}
	return token;
}

export async function diffbotRequest(
	this: IExecuteFunctions,
	itemIndex: number,
	options: Omit<IHttpRequestOptions, 'headers'> & { headers?: IDataObject },
): Promise<unknown> {
	const requestOptions: IHttpRequestOptions = {
		json: true,
		...options,
		headers: { 'User-Agent': USER_AGENT, 'X-Client-Source': 'n8n', ...options.headers },
	};
	const token = await getApiToken.call(this, itemIndex);
	try {
		return await this.helpers.httpRequestWithAuthentication.call(
			this,
			CREDENTIAL_NAME,
			requestOptions,
		);
	} catch (error) {
		throw toDiffbotApiError(this.getNode(), error, itemIndex, token);
	}
}

/** Return `value` if it is an array; otherwise fail, so a bad response never looks like no results. */
export async function requireArray<T>(
	this: IExecuteFunctions,
	itemIndex: number,
	value: unknown,
	body: unknown,
): Promise<T[]> {
	if (Array.isArray(value)) return value as T[];
	const token = await getApiToken.call(this, itemIndex);
	throw toBadResponseError(this.getNode(), body, itemIndex, token);
}

/** POST a DQL query and return the entities from the response. */
export async function runDql(
	this: IExecuteFunctions,
	itemIndex: number,
	query: string,
	size: number,
	offset: number,
	qs?: IDataObject,
): Promise<IDataObject[]> {
	const body: IDataObject = { query, size };
	if (offset > 0) body.from = offset;
	const response = (await diffbotRequest.call(this, itemIndex, {
		method: 'POST',
		url: ENDPOINTS.dql,
		body,
		timeout: DQL_TIMEOUT_MS,
		...(qs ? { qs } : {}),
	})) as DqlResponse;
	const rows = await requireArray.call(this, itemIndex, response?.data, response);
	const entities: IDataObject[] = [];
	for (const row of rows as Array<IDataObject | null>) {
		if (!row) continue;
		const entity = 'entity' in row ? (row.entity as IDataObject | null) : row;
		if (entity) entities.push(entity);
	}
	return entities;
}
