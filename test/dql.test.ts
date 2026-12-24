import { describe, expect, it } from 'vitest';
import {
	buildArticleQuery,
	buildOrganizationQuery,
	buildPersonQuery,
	needsArchive,
	normalizeDomain,
	quote,
} from '../nodes/Diffbot/dql';

describe('quote', () => {
	it('escapes quotes and backslashes', () => {
		expect(quote('a"b\\c', 'F')).toBe('"a\\"b\\\\c"');
	});
	it('collapses whitespace', () => {
		expect(quote('  a \n  b ', 'F')).toBe('"a b"');
	});
	it('strips control and zero-width characters', () => {
		expect(quote('a\u0000b\u0085c\u200bd\u2060e \u0001 f', 'F')).toBe('"abcde f"');
		expect(() => quote('\u200b\u0000', 'F')).toThrow('must not be empty');
	});
	it('rejects empty and long values', () => {
		expect(() => quote('   ', 'F')).toThrow();
		expect(() => quote('x'.repeat(201), 'F')).toThrow();
	});
});

describe('organization query', () => {
	it('requires a filter', () => {
		expect(() => buildOrganizationQuery({})).toThrow('Add at least one filter');
		expect(() => buildOrganizationQuery({ publicOnly: true })).toThrow('Add at least one filter');
	});
	it('prevents injection', () => {
		expect(buildOrganizationQuery({ name: 'acme" OR type:Person' })).toBe(
			'type:Organization name:"acme\\" OR type:Person"',
		);
	});
	it('normalizes domains', () => {
		expect(normalizeDomain('https://www.Diffbot.com/about')).toBe('diffbot.com');
		expect(() => normalizeDomain('not a domain')).toThrow();
	});
	it('builds ranges and flags', () => {
		const q = buildOrganizationQuery({
			homepage: 'diffbot.com',
			industry: 'Software',
			city: 'Austin',
			country: 'USA',
			minEmployees: 10,
			maxEmployees: 100,
			minRevenue: 1,
			maxRevenue: 9,
			publicOnly: true,
		});
		expect(q).toBe(
			'type:Organization homepageUri:"diffbot.com" categories.name:"Software" location.city.name:"Austin" location.country.name:"USA" nbEmployees>=10 nbEmployees<=100 revenue.value>=1 revenue.value<=9 isPublic:true',
		);
	});
});

describe('organization ranges', () => {
	it.each([
		[{ minEmployees: -1 }, 'must not be negative'],
		[{ maxRevenue: -0.5 }, 'must not be negative'],
		[{ minEmployees: 10, maxEmployees: 5 }, 'Min Employees must not be greater'],
		[{ minRevenue: 10, maxRevenue: 5 }, 'Min Revenue must not be greater'],
		[{ maxRevenue: 1e21 }, 'too large'],
	])('rejects %j', (range, message) => {
		expect(() => buildOrganizationQuery({ name: 'x', ...range })).toThrow(message);
	});
});

describe('person query', () => {
	it('builds clauses', () => {
		expect(
			buildPersonQuery({
				name: 'Jane',
				employer: 'Diffbot',
				title: 'CTO',
				city: 'A',
				country: 'B',
			}),
		).toBe(
			'type:Person name:"Jane" employments.{employer.name:"Diffbot" title:"CTO"} location.city.name:"A" location.country.name:"B"',
		);
		expect(buildPersonQuery({ title: 'CTO' })).toBe('type:Person employments.title:"CTO"');
		expect(() => buildPersonQuery({})).toThrow('Add at least one filter');
	});
});

describe('needsArchive', () => {
	const now = Date.parse('2026-12-24T00:00:00Z');
	it('is true only past 150 days', () => {
		expect(needsArchive({ since: '2026-07-27' }, now)).toBe(false);
		expect(needsArchive({ since: '2026-07-26' }, now)).toBe(true);
		expect(needsArchive({}, now)).toBe(false);
	});
});

describe('article query', () => {
	it('builds with dates, language and sort', () => {
		expect(
			buildArticleQuery({
				mentions: 'Diffbot',
				language: 'EN',
				since: '2026-01-01',
				until: '2026-02-01T10:00:00Z',
			}),
		).toBe(
			'type:Article tags.label:"Diffbot" language:"en" date>="2026-01-01" date<="2026-02-01" sortBy:date',
		);
	});
	it('validates', () => {
		expect(() => buildArticleQuery({})).toThrow('Add at least one filter');
		expect(() => buildArticleQuery({ text: 'a', since: '01/02/2026' })).toThrow('YYYY-MM-DD');
		expect(() => buildArticleQuery({ text: 'a', since: '2026-02-30' })).toThrow('YYYY-MM-DD');
		expect(() =>
			buildArticleQuery({ text: 'a', since: '2026-03-01', until: '2026-01-01' }),
		).toThrow('Since');
		expect(() => buildArticleQuery({ text: 'a', language: 'eng' })).toThrow('two-letter');
	});
});
