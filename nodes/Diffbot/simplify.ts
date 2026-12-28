import type { IDataObject } from 'n8n-workflow';
import { truncate } from './utils';

type Obj = IDataObject;

function asObj(v: unknown): Obj | undefined {
	return v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : undefined;
}

function asArr(v: unknown): unknown[] {
	return Array.isArray(v) ? v : [];
}

export function dateStr(v: unknown): string | undefined {
	if (typeof v === 'string') return v;
	const o = asObj(v);
	if (!o) return undefined;
	if (typeof o.str === 'string') return o.str.replace(/^d/, '');
	if (typeof o.timestamp === 'number') return new Date(o.timestamp).toISOString();
	return undefined;
}

export function locationStr(loc: unknown): string | undefined {
	const o = asObj(loc);
	if (!o) return undefined;
	if (typeof o.address === 'string' && o.address) return o.address;
	const parts = ['city', 'region', 'country']
		.map((k) => asObj(o[k])?.name)
		.filter((x): x is string => typeof x === 'string' && x !== '');
	return parts.length ? parts.join(', ') : undefined;
}

export function labels(arr: unknown, n: number): string[] {
	const out: string[] = [];
	for (const item of asArr(arr)) {
		if (typeof item === 'string') out.push(item);
		else {
			const o = asObj(item);
			const l = o?.label ?? o?.name;
			if (typeof l === 'string') out.push(l);
		}
		if (out.length >= n) break;
	}
	return out;
}

function clean(o: Obj): Obj {
	const out: Obj = {};
	for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
	return out;
}

function linkedIn(e: Obj): string | undefined {
	const s = asObj(e.linkedInUri) ?? undefined;
	if (typeof e.linkedInUri === 'string') return e.linkedInUri;
	return typeof s?.uri === 'string' ? s.uri : undefined;
}

export function simplifyOrganization(e: Obj): Obj {
	const rev = asObj(e.revenue);
	let revenue: string | number | undefined;
	if (rev && rev.value !== undefined) {
		revenue = rev.currency ? `${String(rev.value)} ${String(rev.currency)}` : (rev.value as number);
	} else if (typeof e.revenue === 'number') revenue = e.revenue;
	const categories = labels(e.categories, 5);
	const industries = categories.length ? categories : labels(e.industries, 5);
	return clean({
		diffbotUri: e.diffbotUri,
		name: e.name,
		homepageUri: e.homepageUri,
		description: e.description,
		industries: industries.length ? industries : undefined,
		location: locationStr(e.location),
		nbEmployees: e.nbEmployees,
		revenue,
		foundingDate: dateStr(e.foundingDate),
		linkedInUri: linkedIn(e),
	});
}

export function simplifyPerson(e: Obj): Obj {
	const jobs = asArr(e.employments)
		.map(asObj)
		.filter((x): x is Obj => !!x);
	const job = jobs.find((j) => j.isCurrent === true) ?? jobs[0];
	return clean({
		diffbotUri: e.diffbotUri,
		name: e.name,
		description: e.description,
		employer: asObj(job?.employer)?.name,
		title: job?.title,
		location: locationStr(e.location),
		linkedInUri: linkedIn(e),
		homepageUri: e.homepageUri,
		image: e.image,
	});
}

function authorOf(e: Obj): IDataObject[string] {
	if (typeof e.author === 'string') return e.author;
	if (Array.isArray(e.authors)) return labels(e.authors, 3).join(', ') || undefined;
	return asObj(e.authors)?.name as IDataObject[string];
}

/** Total characters of full article text returned by one call. */
export const FULL_TEXT_BUDGET = 100_000;

/** Full-text articles, sharing the budget so that every article keeps some of its text. */
export function simplifyArticlesWithText(entities: Obj[], maxChars: number): Obj[] {
	let budget = FULL_TEXT_BUDGET;
	return entities.map((e, index) => {
		const share = Math.floor(budget / (entities.length - index));
		const cap = maxChars > 0 ? Math.min(maxChars, share) : share;
		const out = simplifyArticle(e, true, cap);
		budget -= typeof out.text === 'string' ? out.text.length : 0;
		return out;
	});
}

export function simplifyArticle(e: Obj, includeText: boolean, maxChars: number): Obj {
	const tags = labels(e.tags, 10);
	const text = typeof e.text === 'string' ? e.text : undefined;
	const author = authorOf(e);
	const out: Obj = {
		diffbotUri: e.diffbotUri,
		title: e.title,
		pageUrl: e.pageUrl,
		date: dateStr(e.date),
		siteName: e.siteName,
		author,
		language: e.language,
		sentiment: e.sentiment,
		tags: tags.length ? tags : undefined,
	};
	if (text !== undefined) {
		if (includeText) out.text = truncate(text, maxChars).text;
		else out.summary = truncate(text, 500).text;
	}
	return clean(out);
}

export function simplifyGeneric(e: Obj): Obj {
	return clean({
		diffbotUri: e.diffbotUri,
		type: e.type,
		name: e.name ?? e.title,
		description: e.description ?? e.summary,
		homepageUri: e.homepageUri,
		pageUrl: e.pageUrl,
		date: dateStr(e.date),
	});
}

export function simplifyEntity(e: Obj): Obj {
	switch (e.type) {
		case 'Organization':
			return simplifyOrganization(e);
		case 'Person':
			return simplifyPerson(e);
		case 'Article':
			return simplifyArticle(e, false, 500);
		default:
			return simplifyGeneric(e);
	}
}

/** The page body: the first non-empty of `content` (mode=llm), `markdown` and `text`. */
export function bodyOf(obj: Obj): string | undefined {
	return [obj.content, obj.markdown, obj.text].find(
		(v): v is string => typeof v === 'string' && v !== '',
	);
}

const MAX_LIST_ENTRIES = 25;
const MAX_POSTS = 20;
const MAX_ENTRY_CHARS = 500;

interface Capped {
	entries?: Obj[];
	truncated: boolean;
}

/** Cap the number of `items` / `posts` and the length of each one's text. */
function capEntries(
	value: unknown,
	maxEntries: number,
	maxChars: number,
	textKey: string,
	keys: string[],
): Capped {
	const all = asArr(value)
		.map(asObj)
		.filter((x): x is Obj => !!x);
	if (!all.length) return { truncated: false };
	const cap = maxChars > 0 ? Math.min(maxChars, MAX_ENTRY_CHARS) : MAX_ENTRY_CHARS;
	let truncated = all.length > maxEntries;
	const entries = all.slice(0, maxEntries).map((entry) => {
		const out: Obj = {};
		for (const k of keys) out[k] = entry[k];
		if (typeof entry[textKey] === 'string') {
			const t = truncate(entry[textKey] as string, cap);
			truncated = truncated || t.truncated;
			out[textKey] = t.text;
		}
		return clean(out);
	});
	return { entries, truncated };
}

/** Per-type fields, added after type, title and pageUrl. At most 10 keys per result in total. */
function typeFields(obj: Obj): Obj {
	switch (obj.type) {
		case 'product':
			return {
				brand: obj.brand,
				offerPrice: obj.offerPrice,
				regularPrice: obj.regularPrice,
				availability: obj.availability,
				sku: obj.sku,
			};
		case 'job':
			return {
				employer: asObj(obj.employer)?.name,
				location: locationStr(asArr(obj.locations)[0] ?? obj.location),
				remote: obj.remote,
				postedDate: dateStr(obj.postedDate ?? obj.date),
				skills: asArr(obj.skills).length
					? labels(
							asArr(obj.skills).map((s) => asObj(s)?.skill ?? s),
							10,
						)
					: undefined,
			};
		case 'event':
			return {
				startDate: dateStr(obj.startDate),
				endDate: dateStr(obj.endDate),
				venue: obj.venue,
				location: locationStr(obj.location),
			};
		case 'image':
			return {
				url: obj.url,
				naturalWidth: obj.naturalWidth,
				naturalHeight: obj.naturalHeight,
				humanLanguage: obj.humanLanguage,
				tags: asArr(obj.tags).length ? labels(obj.tags, 10) : undefined,
			};
		case 'video':
			return {
				url: obj.url,
				author: obj.author,
				date: dateStr(obj.date),
				duration: obj.duration,
				viewCount: obj.viewCount,
			};
		case 'list':
			return { siteName: obj.siteName };
		case 'discussion':
			return {
				numPosts: obj.numPosts,
				participants: obj.participants ?? obj.numParticipants,
				humanLanguage: obj.humanLanguage,
			};
		default:
			return {
				siteName: obj.siteName,
				author: authorOf(obj),
				date: dateStr(obj.date),
				humanLanguage: obj.humanLanguage,
				diffbotUri: obj.diffbotUri,
			};
	}
}

export function simplifyExtracted(obj: Obj, maxChars: number): Obj {
	const out: Obj = { type: obj.type, title: obj.title, pageUrl: obj.pageUrl, ...typeFields(obj) };
	let truncated: boolean | undefined;

	if (obj.type === 'list') {
		const items = capEntries(obj.items, MAX_LIST_ENTRIES, maxChars, 'summary', [
			'title',
			'link',
			'date',
		]);
		out.items = items.entries;
		if (items.entries) truncated = items.truncated;
	}
	if (obj.type === 'discussion') {
		const posts = capEntries(obj.posts, MAX_POSTS, maxChars, 'text', ['author', 'date']);
		out.posts = posts.entries;
		if (posts.entries) truncated = posts.truncated;
	}

	const body = bodyOf(obj) ?? (obj.type === 'event' ? (obj.description as string) : undefined);
	// The posts already hold a discussion's text
	if (typeof body === 'string' && out.posts === undefined) {
		const t = truncate(body, maxChars);
		out.text = t.text;
		truncated = truncated || t.truncated;
	}
	out.truncated = truncated;
	return clean(out);
}
