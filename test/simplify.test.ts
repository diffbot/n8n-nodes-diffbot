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
	it('truncate', () => {
		expect(truncate('abcdef', 3)).toEqual({ text: 'abc', truncated: true });
		expect(truncate('abcdef', 0)).toEqual({ text: 'abcdef', truncated: false });
		expect(truncate('abc', 3).truncated).toBe(false);
	});
});
