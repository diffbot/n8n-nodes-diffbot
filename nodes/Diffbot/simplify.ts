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
	const industries = labels(e.industries, 5);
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

export function simplifyArticle(e: Obj, includeText: boolean, maxChars: number): Obj {
	const tags = labels(e.tags, 10);
	const text = typeof e.text === 'string' ? e.text : undefined;
	const author = typeof e.author === 'string' ? e.author : asObj(e.authors)?.name;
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

export function simplifyExtracted(obj: Obj, maxChars: number): Obj {
	const text = typeof obj.text === 'string' ? truncate(obj.text, maxChars).text : undefined;
	return clean({
		type: obj.type,
		title: obj.title,
		pageUrl: obj.pageUrl,
		siteName: obj.siteName,
		author: obj.author,
		date: dateStr(obj.date),
		humanLanguage: obj.humanLanguage,
		diffbotUri: obj.diffbotUri,
		text,
	});
}
