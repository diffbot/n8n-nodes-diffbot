import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { toDiffbotApiError } from './errors';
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
	try {
		return await this.helpers.httpRequestWithAuthentication.call(
			this,
			CREDENTIAL_NAME,
			requestOptions,
		);
	} catch (error) {
		throw toDiffbotApiError(this.getNode(), error, itemIndex);
	}
}

/** POST a DQL query and return the entities from the response. */
export async function runDql(
	this: IExecuteFunctions,
	itemIndex: number,
	query: string,
	size: number,
	offset: number,
): Promise<IDataObject[]> {
	const body: IDataObject = { query, size };
	if (offset > 0) body.from = offset;
	const response = (await diffbotRequest.call(this, itemIndex, {
		method: 'POST',
		url: ENDPOINTS.dql,
		body,
	})) as { data?: IDataObject[] };
	return (response?.data ?? []).map((d) => (d.entity as IDataObject | undefined) ?? d);
}
