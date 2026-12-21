/**
 * DQL query builders. The quoting approach is ported from the Diffbot Dify plugin's
 * dql_builder and the Diffbot SDK (both MIT). User text is always quoted and escaped so it
 * cannot inject extra clauses; numeric clauses are built from validated numbers only.
 *
 * Field paths follow the DQL ontology; verify during manual QA.
 */
import { DiffbotValidationError } from './utils';

export const MAX_VALUE_LENGTH = 200;

export function quote(value: string, field: string): string {
	const v = String(value ?? '')
		.replace(/\s+/g, ' ')
		.trim();
	if (!v) throw new DiffbotValidationError(`${field} must not be empty`);
	if (v.length > MAX_VALUE_LENGTH) {
		throw new DiffbotValidationError(`${field} must be at most ${MAX_VALUE_LENGTH} characters`);
	}
	return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function normalizeDomain(input: string): string {
	const d = String(input ?? '')
		.trim()
		.toLowerCase()
		.replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
		.replace(/^www\./, '')
		.split(/[/?#]/)[0]
		.replace(/:\d+$/, '');
	if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) {
		throw new DiffbotValidationError('Homepage must be a website or domain, e.g. diffbot.com');
	}
	return d;
}

export function isoDate(value: string, field: string): string {
	const s = String(value ?? '').trim();
	const day = /^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(s) ? s.slice(0, 10) : '';
	const bad = new DiffbotValidationError(`${field} must be a date in YYYY-MM-DD format`);
	if (!day) throw bad;
	const d = new Date(`${day}T00:00:00Z`);
	if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) throw bad;
	return day;
}

export function languageCode(value: string): string {
	const l = String(value ?? '')
		.trim()
		.toLowerCase();
	if (!/^[a-z]{2}$/.test(l)) {
		throw new DiffbotValidationError('Language must be a two-letter code, e.g. en');
	}
	return l;
}

function num(value: unknown, field: string): number {
	const n = Number(value);
	if (!Number.isFinite(n)) throw new DiffbotValidationError(`${field} must be a number`);
	return Math.floor(n);
}

function isSet(v: unknown): boolean {
	return v !== undefined && v !== null && String(v).trim() !== '';
}

export interface OrganizationFilters {
	name?: string;
	homepage?: string;
	industry?: string;
	city?: string;
	country?: string;
	minEmployees?: number;
	maxEmployees?: number;
	minRevenue?: number;
	maxRevenue?: number;
	publicOnly?: boolean;
}

export function buildOrganizationQuery(f: OrganizationFilters): string {
	if (![f.name, f.homepage, f.industry, f.city, f.country].some(isSet)) {
		throw new DiffbotValidationError(
			'Add at least one filter: Name, Homepage, Industry, City or Country',
		);
	}
	const c = ['type:Organization'];
	if (isSet(f.name)) c.push(`name:${quote(f.name as string, 'Name')}`);
	if (isSet(f.homepage)) c.push(`homepageUri:"${normalizeDomain(f.homepage as string)}"`);
	if (isSet(f.industry)) c.push(`industries:${quote(f.industry as string, 'Industry')}`);
	if (isSet(f.city)) c.push(`location.city.name:${quote(f.city as string, 'City')}`);
	if (isSet(f.country)) c.push(`location.country.name:${quote(f.country as string, 'Country')}`);
	if (isSet(f.minEmployees)) c.push(`nbEmployees>=${num(f.minEmployees, 'Min Employees')}`);
	if (isSet(f.maxEmployees)) c.push(`nbEmployees<=${num(f.maxEmployees, 'Max Employees')}`);
	if (isSet(f.minRevenue)) c.push(`revenue.value>=${num(f.minRevenue, 'Min Revenue')}`);
	if (isSet(f.maxRevenue)) c.push(`revenue.value<=${num(f.maxRevenue, 'Max Revenue')}`);
	if (f.publicOnly === true) c.push('isPublic:true');
	return c.join(' ');
}

export interface PersonFilters {
	name?: string;
	employer?: string;
	title?: string;
	city?: string;
	country?: string;
}

export function buildPersonQuery(f: PersonFilters): string {
	if (![f.name, f.employer, f.title, f.city, f.country].some(isSet)) {
		throw new DiffbotValidationError(
			'Add at least one filter: Name, Employer, Title, City or Country',
		);
	}
	const c = ['type:Person'];
	if (isSet(f.name)) c.push(`name:${quote(f.name as string, 'Name')}`);
	if (isSet(f.employer))
		c.push(`employments.employer.name:${quote(f.employer as string, 'Employer')}`);
	if (isSet(f.title)) c.push(`employments.title:${quote(f.title as string, 'Title')}`);
	if (isSet(f.city)) c.push(`location.city.name:${quote(f.city as string, 'City')}`);
	if (isSet(f.country)) c.push(`location.country.name:${quote(f.country as string, 'Country')}`);
	return c.join(' ');
}

export interface ArticleFilters {
	mentions?: string;
	text?: string;
	title?: string;
	publisher?: string;
	language?: string;
	since?: string;
	until?: string;
}

export function buildArticleQuery(f: ArticleFilters): string {
	if (![f.mentions, f.text, f.title].some(isSet)) {
		throw new DiffbotValidationError('Add at least one filter: Mentions, Text or Title');
	}
	const c = ['type:Article'];
	if (isSet(f.mentions)) c.push(`tags.label:${quote(f.mentions as string, 'Mentions')}`);
	if (isSet(f.text)) c.push(`text:${quote(f.text as string, 'Text')}`);
	if (isSet(f.title)) c.push(`title:${quote(f.title as string, 'Title')}`);
	if (isSet(f.publisher)) c.push(`siteName:${quote(f.publisher as string, 'Publisher')}`);
	if (isSet(f.language)) c.push(`language:"${languageCode(f.language as string)}"`);
	const since = isSet(f.since) ? isoDate(f.since as string, 'Since') : undefined;
	const until = isSet(f.until) ? isoDate(f.until as string, 'Until') : undefined;
	if (since && until && since > until) {
		throw new DiffbotValidationError('Since must not be after Until');
	}
	if (since) c.push(`date>="${since}"`);
	if (until) c.push(`date<="${until}"`);
	c.push('sortBy:date');
	return c.join(' ');
}
