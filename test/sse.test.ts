import { describe, expect, it } from 'vitest';
import {
	extractJson,
	isFunctionCallLeak,
	readChatResponse,
	stripThink,
} from '../nodes/Diffbot/sse';
import { ASK_STREAM } from './fixtures/askStream';

describe('stream content', () => {
	it('reassembles data lines and ignores DONE and malformed lines', () => {
		expect(stripThink(readChatResponse(ASK_STREAM).content)).toBe(
			'Diffbot is a Knowledge Graph company.',
		);
	});
	it('handles a Buffer', () => {
		expect(readChatResponse(Buffer.from(ASK_STREAM)).content).toContain('Diffbot ');
	});
	it('handles a non-stream object and a non-stream JSON string', () => {
		const body = { choices: [{ message: { content: 'hi' } }] };
		expect(readChatResponse(body).content).toBe('hi');
		expect(readChatResponse(JSON.stringify(body)).content).toBe('hi');
	});
});

describe('readChatResponse', () => {
	const partial = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Partial' } }] })}\n\n`;
	it('reports error events and error bodies', () => {
		expect(readChatResponse('event: error\ndata: boom\n\n').error).toBe('boom');
		expect(readChatResponse(`${partial}data: {"error":{"message":"boom"}}\n`)).toMatchObject({
			content: 'Partial',
			error: 'boom',
		});
		expect(readChatResponse({ errors: ['boom'] }).error).toBe('boom');
		expect(readChatResponse(partial).error).toBeUndefined();
	});
	it('reports the finish reason', () => {
		const stream = `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'length' }] })}\n`;
		expect(readChatResponse(partial + stream).finishReason).toBe('length');
	});
});

describe('stripThink', () => {
	it('removes closed and unclosed blocks', () => {
		expect(stripThink('<think>a</think>b<think>c')).toBe('b');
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
	it('allows keys the schema declares', () => {
		const schema = { properties: { name: {}, parameters: {} } };
		expect(isFunctionCallLeak({ name: 'x', parameters: {} }, schema)).toBe(false);
	});
});
