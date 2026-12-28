import type { IDataObject } from 'n8n-workflow';

/** Input validation failure; converted into a NodeOperationError by the node. */
export class DiffbotValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DiffbotValidationError';
	}
}

function isPrivateIpv4(a: number, b: number): boolean {
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168)
	);
}

/** Loopback, private and link-local hosts. `host` is a hostname as normalized by `URL`. */
function isPrivateHost(host: string): boolean {
	const h = host.toLowerCase().replace(/\.+$/, '');
	if (h === 'localhost' || /\.(localhost|local|internal)$/.test(h)) return true;
	const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
	if (v4) return isPrivateIpv4(Number(v4[1]), Number(v4[2]));
	if (!h.startsWith('[')) return false;
	const v6 = h.slice(1, -1);
	const mapped = /^::ffff:([0-9a-f]{1,4}):[0-9a-f]{1,4}$/.exec(v6);
	if (mapped) {
		const high = parseInt(mapped[1], 16);
		return isPrivateIpv4(high >> 8, high & 0xff);
	}
	// ::, ::1, unique local (fc00::/7) and link-local (fe80::/10)
	return (
		v6 === '::' || v6 === '::1' || /^f[cd][0-9a-f]{2}:/.test(v6) || /^fe[89ab][0-9a-f]:/.test(v6)
	);
}

/** Trim, add https:// when no scheme is given and allow only public http(s) URLs. */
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
	if (parsed.username || parsed.password) {
		throw new DiffbotValidationError('URL must not contain a username or password');
	}
	if (isPrivateHost(parsed.hostname)) {
		throw new DiffbotValidationError('URL must point to a public host');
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

function toFinite(value: unknown): number | undefined {
	if (value === null || value === undefined || String(value).trim() === '') return undefined;
	const n = Number(value);
	return Number.isFinite(n) ? n : undefined;
}

/** Coerce a parameter to an integer within [min, max]. Blank or non-numeric input uses the fallback. */
export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, Math.floor(toFinite(value) ?? fallback)));
}

export const DEFAULT_MAX_CHARACTERS = 20000;

/** Max Characters: 0 means no limit; blank, negative or non-numeric input uses the default. */
export function parseMaxCharacters(value: unknown): number {
	const n = toFinite(value);
	return n === undefined || n < 0 ? DEFAULT_MAX_CHARACTERS : Math.ceil(n);
}
