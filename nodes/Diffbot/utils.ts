import type { IDataObject } from 'n8n-workflow';

/** Input validation failure; converted into a NodeOperationError by the node. */
export class DiffbotValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DiffbotValidationError';
	}
}

/** Trim, add https:// when no scheme is given and allow only http(s) URLs. */
export function normalizeUrl(input: unknown): string {
	const raw = String(input ?? '').trim();
	if (!raw) throw new DiffbotValidationError('URL is required');
	const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
	let parsed: URL | undefined;
	try {
		parsed = new URL(withScheme);
	} catch {
		parsed = undefined;
	}
	if (!parsed) throw new DiffbotValidationError('URL is not valid');
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new DiffbotValidationError('URL must start with http:// or https://');
	}
	return parsed.toString();
}

/** max <= 0 means no limit. */
export function truncate(text: string, max: number): { text: string; truncated: boolean } {
	if (!(max > 0) || text.length <= max) return { text, truncated: false };
	return { text: text.slice(0, max), truncated: true };
}

/** Accepts a JSON object or a string containing one. Arrays are rejected. */
export function parseJsonParam(value: unknown): IDataObject {
	let parsed: unknown = value;
	if (typeof value === 'string') {
		let ok = true;
		try {
			parsed = JSON.parse(value);
		} catch {
			ok = false;
		}
		if (!ok) throw new DiffbotValidationError('JSON Schema is not valid JSON');
	}
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new DiffbotValidationError('JSON Schema must be a JSON object');
	}
	return parsed as IDataObject;
}

/** Coerce a parameter to a finite number, falling back to a default. */
export function toNumber(value: unknown, fallback: number): number {
	const n = Number(value);
	return Number.isFinite(n) ? n : fallback;
}
