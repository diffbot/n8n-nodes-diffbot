import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import type { INode, JsonObject } from 'n8n-workflow';
import { DiffbotValidationError } from './utils';

/** Remove anything that looks like a Diffbot token from a string. */
export function scrubSecrets(text: string): string {
	return text
		.replace(/([?&]token=)[^&\s"'#]*/gi, '$1***')
		.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***')
		.replace(/("token"\s*:\s*")[^"]*/gi, '$1***');
}

interface LooseError {
	httpCode?: unknown;
	statusCode?: unknown;
	message?: unknown;
	description?: unknown;
	response?: { status?: unknown; data?: unknown; headers?: Record<string, unknown> };
	cause?: { response?: LooseError['response'] };
	context?: { data?: unknown };
}

function pickStatus(e: LooseError): number | undefined {
	const candidates = [e.httpCode, e.response?.status, e.cause?.response?.status, e.statusCode];
	for (const c of candidates) {
		const n = Number(c);
		if (Number.isInteger(n) && n >= 100 && n < 600) return n;
	}
	return undefined;
}

function pickServerMessage(e: LooseError): string {
	const body = e.response?.data ?? e.cause?.response?.data ?? e.context?.data;
	let fromBody: unknown;
	if (body && typeof body === 'object') {
		const b = body as { message?: unknown; error?: unknown };
		fromBody = b.message ?? b.error;
	} else if (typeof body === 'string') {
		fromBody = body.slice(0, 300);
	}
	const raw = fromBody ?? e.description ?? e.message ?? '';
	return scrubSecrets(typeof raw === 'string' ? raw : JSON.stringify(raw));
}

/**
 * Build a fresh NodeApiError from sanitized data only. The caught error is never
 * passed through because its cause/config can contain the API token.
 */
export function toDiffbotApiError(node: INode, error: unknown, itemIndex: number): NodeApiError {
	const e = (error ?? {}) as LooseError;
	const status = pickStatus(e);
	const server = pickServerMessage(e);
	const response = e.response ?? e.cause?.response;
	const retryAfter = response?.headers?.['retry-after'];

	let message: string;
	let description: string;
	if (status === 401 || status === 403) {
		message = 'Diffbot rejected the API token';
		description = 'Check the Diffbot API credential. You can find your token at app.diffbot.com.';
	} else if (status === 404) {
		message = 'Diffbot could not find the requested resource';
		description = server;
	} else if (status === 429) {
		message = 'Diffbot rate limit reached';
		const parts: string[] = [];
		if (retryAfter !== undefined && retryAfter !== '') {
			parts.push(`Retry after ${String(retryAfter)} seconds.`);
		}
		parts.push('Enable Retry On Fail in the node settings to retry automatically.');
		description = parts.join(' ');
	} else if (status !== undefined && status >= 500) {
		message = `Diffbot service error (status ${status})`;
		description = `Try again later. ${server}`.trim();
	} else if (status !== undefined) {
		message = `Diffbot request failed (status ${status})`;
		description = server;
	} else {
		message = 'Could not reach Diffbot';
		description = server;
	}

	return new NodeApiError(
		node,
		{ message: server, httpCode: status ? String(status) : null } as JsonObject,
		{ message, description, httpCode: status ? String(status) : undefined, itemIndex },
	);
}

/** Keep n8n errors as-is; wrap everything else without leaking secrets. */
export function toNodeError(
	node: INode,
	error: unknown,
	itemIndex: number,
): NodeApiError | NodeOperationError {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) return error;
	if (error instanceof DiffbotValidationError) {
		return new NodeOperationError(node, error.message, { itemIndex });
	}
	const msg = error instanceof Error ? error.message : String(error);
	return new NodeOperationError(node, scrubSecrets(msg), { itemIndex });
}
