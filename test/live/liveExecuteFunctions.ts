import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { applyDiffbotAuth } from '../../credentials/DiffbotApi.credentials';
import { NODE } from '../helpers/fakeExecuteFunctions';

/** Like n8n's HTTP helper, as far as this node needs it: authenticate, send, parse. */
async function send(token: string, options: IHttpRequestOptions): Promise<unknown> {
	const request = await applyDiffbotAuth({ apiToken: token }, options);
	const url = new URL(request.url);
	for (const [key, value] of Object.entries(request.qs ?? {})) {
		url.searchParams.set(key, String(value));
	}
	const headers = { ...request.headers } as Record<string, string>;
	let body: string | undefined;
	if (request.body !== undefined) {
		headers['Content-Type'] ??= 'application/json';
		body = JSON.stringify(request.body);
	}
	const response = await fetch(url, {
		method: request.method,
		headers,
		body,
		signal: request.timeout ? AbortSignal.timeout(request.timeout) : undefined,
	});
	const text = await response.text();
	let data: unknown = text;
	if (request.json !== false) {
		try {
			data = JSON.parse(text);
		} catch {
			// keep the text
		}
	}
	// Never include the URL: it carries the token
	if (!response.ok) {
		throw Object.assign(new Error(`HTTP ${response.status}`), {
			response: { status: response.status, data },
		});
	}
	return data;
}

/** An execution context for one item that makes real requests. */
export function createLive(token: string, params: IDataObject): IExecuteFunctions {
	return {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name: string, _i: number, fallback?: unknown) => params[name] ?? fallback,
		getNode: () => NODE,
		continueOnFail: () => false,
		getCredentials: async () => ({ apiToken: token }),
		helpers: {
			httpRequestWithAuthentication: async (_name: string, options: IHttpRequestOptions) =>
				await send(token, options),
		},
	} as unknown as IExecuteFunctions;
}
