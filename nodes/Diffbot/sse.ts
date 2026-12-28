/**
 * Helpers for the LLM chat endpoint. Logic ported from the Diffbot SDK (MIT).
 */
import type { IDataObject } from 'n8n-workflow';
import { DiffbotValidationError } from './utils';

interface ChatShape {
	choices?: Array<{
		delta?: { content?: string };
		message?: { content?: string };
		finish_reason?: string | null;
	}>;
	error?: unknown;
	errors?: unknown;
	message?: unknown;
}

export interface ChatReply {
	content: string;
	/** Set when the server reported a failure, even after sending part of an answer */
	error?: string;
	finishReason?: string;
}

function errorText(value: unknown): string {
	const message = (value as { message?: unknown } | null)?.message ?? value;
	return typeof message === 'string' ? message : JSON.stringify(message);
}

function addChunk(reply: ChatReply, obj: ChatShape): void {
	const error = obj.error ?? (Array.isArray(obj.errors) ? (obj.errors[0] as unknown) : undefined);
	if (error) reply.error = errorText(error);
	const choice = obj.choices?.[0];
	reply.content += choice?.delta?.content ?? choice?.message?.content ?? '';
	if (choice?.finish_reason) reply.finishReason = choice.finish_reason;
}

export function readChatResponse(raw: unknown): ChatReply {
	const reply: ChatReply = { content: '' };
	if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
	if (raw && typeof raw === 'object') {
		addChunk(reply, raw as ChatShape);
		return reply;
	}
	const text = String(raw ?? '');
	let sawData = false;
	let errorEvent = false;
	for (const line of text.split('\n')) {
		const trimmed = line.replace(/\r$/, '');
		if (!trimmed) errorEvent = false;
		if (/^event:\s*error\s*$/.test(trimmed)) {
			errorEvent = true;
			sawData = true;
			reply.error ??= 'The answer stream reported an error';
		}
		if (!trimmed.startsWith('data:')) continue;
		sawData = true;
		const payload = trimmed.slice(5).replace(/^ /, '').trim();
		if (!payload || payload === '[DONE]') continue;
		let chunk: ChatShape | undefined;
		try {
			chunk = JSON.parse(payload) as ChatShape;
		} catch {
			// skip malformed event
		}
		if (errorEvent) reply.error = errorText(chunk?.error ?? chunk?.message ?? chunk ?? payload);
		else if (chunk) addChunk(reply, chunk);
	}
	if (!sawData) {
		try {
			addChunk(reply, JSON.parse(text) as ChatShape);
		} catch {
			// not a chat response: the content stays empty
		}
	}
	return reply;
}

/** Remove reasoning blocks, including one that was never closed. */
export function stripThink(text: string): string {
	return text
		.replace(/<think>[\s\S]*?<\/think>/g, '')
		.replace(/<think>[\s\S]*$/, '')
		.trim();
}

/** Parse text that is entirely JSON (optionally fenced); undefined otherwise. */
export function parseWholeJson(text: string): unknown {
	try {
		return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
	} catch {
		return undefined;
	}
}

export function extractJson(text: string): unknown {
	const cleaned = stripThink(text)
		.replace(/^```(?:json)?\s*|\s*```$/gm, '')
		.trim();
	try {
		return JSON.parse(cleaned);
	} catch {
		// fall through to span search
	}
	const spans: Array<[number, string, string]> = [
		[cleaned.indexOf('{'), '{', '}'],
		[cleaned.indexOf('['), '[', ']'],
	];
	spans.sort((a, b) => a[0] - b[0]);
	for (const [start, , close] of spans) {
		if (start < 0) continue;
		const end = cleaned.lastIndexOf(close);
		if (end <= start) continue;
		try {
			return JSON.parse(cleaned.slice(start, end + 1));
		} catch {
			// try next span
		}
	}
	throw new DiffbotValidationError('Diffbot returned an answer that is not valid JSON');
}

/**
 * True when the model returned a tool/function call instead of an answer. An object with those
 * keys is a real answer when the user's JSON Schema asks for them.
 */
export function isFunctionCallLeak(value: unknown, schema?: IDataObject): boolean {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const declared = (schema?.properties ?? {}) as IDataObject;
	if ('name' in declared && ('arguments' in declared || 'parameters' in declared)) return false;
	const v = value as IDataObject;
	return typeof v.name === 'string' && ('arguments' in v || 'parameters' in v) && !('answer' in v);
}
