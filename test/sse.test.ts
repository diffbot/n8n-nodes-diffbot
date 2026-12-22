import { describe, expect, it } from 'vitest';
import {
	collectSseContent,
	extractJson,
	isFunctionCallLeak,
	stripThink,
} from '../nodes/Diffbot/sse';
import { ASK_STREAM } from './fixtures/askStream';

describe('collectSseContent', () => {
	it('reassembles data lines and ignores DONE and malformed lines', () => {
		expect(stripThink(collectSseContent(ASK_STREAM))).toBe('Diffbot is a Knowledge Graph company.');
	});
	it('handles a Buffer', () => {
		expect(collectSseContent(Buffer.from(ASK_STREAM))).toContain('Diffbot ');
	});
	it('handles a non-stream object and a non-stream JSON string', () => {
		const body = { choices: [{ message: { content: 'hi' } }] };
		expect(collectSseContent(body)).toBe('hi');
		expect(collectSseContent(JSON.stringify(body))).toBe('hi');
	});
});

describe('extractJson', () => {
	it('parses fenced, embedded, array and think-prefixed JSON', () => {
		expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
		expect(extractJson('Sure! {"a":1} hope that helps')).toEqual({ a: 1 });
		expect(extractJson('here: [1,2]')).toEqual([1, 2]);
		expect(extractJson('<think>{"x":1}</think>{"a":2}')).toEqual({ a: 2 });
	});
	it('throws on invalid JSON', () => {
		expect(() => extractJson('no json here')).toThrow('not valid JSON');
	});
});

describe('isFunctionCallLeak', () => {
	it('detects function calls', () => {
		expect(isFunctionCallLeak({ name: 'search', arguments: {} })).toBe(true);
		expect(isFunctionCallLeak({ answer: 'x' })).toBe(false);
		expect(isFunctionCallLeak([1])).toBe(false);
	});
});
