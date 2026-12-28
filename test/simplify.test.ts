import type { IDataObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import {
	simplifyArticle,
	simplifyEntity,
	simplifyExtracted,
	simplifyOrganization,
	simplifyPerson,
} from '../nodes/Diffbot/simplify';
import { truncate } from '../nodes/Diffbot/utils';
import article from './fixtures/dql-article.json';
import org from './fixtures/dql-organization.json';
import person from './fixtures/dql-person.json';
import extracted from './fixtures/extract-article.json';

describe('simplify', () => {
	it('organization', () => {
		const s = simplifyOrganization(org.data[0].entity);
		expect(Object.keys(s).length).toBeLessThanOrEqual(10);
		expect(s.foundingDate).toBe('2008-01-01');
		expect(s.revenue).toBe('5000000 USD');
		expect(s.location).toBe('Menlo Park, California, United States');
		expect(s.industries).toHaveLength(2);
	});
	it('person picks the current employment', () => {
		const s = simplifyPerson(person.data[0].entity);
		expect(s.employer).toBe('Diffbot');
		expect(s.title).toBe('CTO');
		expect(s.location).toBe('Menlo Park, California');
	});
	it('article summary vs full text', () => {
		const e = article.data[0].entity;
		const a = simplifyArticle(e, false, 5);
		expect(a.summary).toBe(e.text);
		expect(a.text).toBeUndefined();
		const b = simplifyArticle(e, true, 5);
		expect(b.text).toBe('Full ');
		expect(b.date).toBe('2026-03-04');
		expect(b.tags).toEqual(['Diffbot', 'Knowledge Graph']);
		expect(Object.keys(b).length).toBeLessThanOrEqual(10);
	});
	it('entity dispatch and extracted', () => {
		expect(simplifyEntity({ type: 'Thing', title: 'T' }).name).toBe('T');
		expect(simplifyEntity(person.data[0].entity).employer).toBe('Diffbot');
		const x = simplifyExtracted(extracted.objects[0], 10);
		expect(x.text).toHaveLength(10);
	});
	const long = 'x'.repeat(600);
	const page = { title: 'T', pageUrl: 'https://example.com', text: 'body' };
	const cases: Array<[string, IDataObject, string[]]> = [
		[
			'article',
			{ siteName: 's', authors: [{ name: 'A' }], date: 'd', humanLanguage: 'en', diffbotUri: 'u' },
			['author', 'diffbotUri'],
		],
		[
			'product',
			{ brand: 'b', offerPrice: '$1', regularPrice: '$2', availability: false, sku: '1' },
			['brand', 'offerPrice', 'availability', 'sku'],
		],
		['list', { items: [{ title: 'i', link: 'l', summary: 's' }] }, ['items']],
		['discussion', { numPosts: 1, participants: 1, posts: [{ text: 'p' }] }, ['posts']],
		[
			'job',
			{
				employer: { name: 'E' },
				locations: [{ address: 'here' }],
				remote: 'REMOTE',
				postedDate: 'd',
				skills: [{ skill: 'DQL' }],
			},
			['employer', 'location', 'skills'],
		],
		[
			'event',
			{ startDate: 'a', endDate: 'b', venue: 'v', location: { address: 'here' } },
			['startDate', 'venue', 'location'],
		],
		[
			'image',
			{ url: 'u', naturalWidth: 1, naturalHeight: 1, humanLanguage: 'en', tags: [{ label: 't' }] },
			['url', 'tags'],
		],
		[
			'video',
			{ url: 'u', author: 'a', date: 'd', duration: 1, viewCount: 2 },
			['url', 'duration', 'viewCount'],
		],
	];
	it.each(cases)('keeps the %s fields within 10 keys', (type, fields, expected) => {
		const s = simplifyExtracted({ ...page, ...fields, type }, 100);
		expect(Object.keys(s).length).toBeLessThanOrEqual(10);
		for (const key of expected) expect(s).toHaveProperty(key);
		expect(s.truncated).toBe(false);
	});
	it('reports truncation and caps items and posts', () => {
		expect(simplifyExtracted({ type: 'article', text: long }, 5).truncated).toBe(true);
		const items = Array.from({ length: 30 }, () => ({ summary: long }));
		const list = simplifyExtracted({ type: 'list', items }, 20000);
		expect(list.items).toHaveLength(25);
		expect((list.items as IDataObject[])[0].summary).toHaveLength(500);
		expect(list.truncated).toBe(true);
		const thread = simplifyExtracted({ type: 'discussion', posts: items }, 20000);
		expect(thread.posts).toHaveLength(20);
		expect(thread.truncated).toBe(true);
	});
	it('fills industries from categories, then industries', () => {
		expect(
			simplifyOrganization({ categories: [{ name: 'A' }], industries: ['B'] }).industries,
		).toEqual(['A']);
		expect(simplifyOrganization({ industries: ['B'] }).industries).toEqual(['B']);
	});
	it('reads an authors array', () => {
		expect(simplifyArticle({ authors: [{ name: 'A' }, { name: 'B' }] }, false, 0).author).toBe(
			'A, B',
		);
	});
	it('truncate', () => {
		expect(truncate('abcdef', 3)).toEqual({ text: 'abc', truncated: true });
		expect(truncate('abcdef', 0)).toEqual({ text: 'abcdef', truncated: false });
		expect(truncate('abc', 3).truncated).toBe(false);
	});
});
