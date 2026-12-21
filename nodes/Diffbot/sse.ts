/**
 * Helpers for the LLM chat endpoint. Logic ported from the Diffbot SDK (MIT).
 */
import type { IDataObject } from 'n8n-workflow';
import { DiffbotValidationError } from './utils';

interface ChatShape {
	choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
}

function contentOf(obj: ChatShape): string {
	const c = obj.choices?.[0];
	return c?.delta?.content ?? c?.message?.content ?? '';
}

export function collectSseContent(raw: unknown): string {
	if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
	if (raw && typeof raw === 'object') return contentOf(raw as ChatShape);
	const text = String(raw ?? '');
	let out = '';
	let sawData = false;
	for (const line of text.split('\n')) {
		const trimmed = line.replace(/\r$/, '');
		if (!trimmed.startsWith('data:')) continue;
		sawData = true;
		const payload = trimmed.slice(5).replace(/^ /, '').trim();
		if (!payload || payload === '[DONE]') continue;
		try {
			out += contentOf(JSON.parse(payload) as ChatShape);
		} catch {
			// skip malformed event
		}
	}
	if (!sawData) {
		try {
			return contentOf(JSON.parse(text) as ChatShape);
		} catch {
			return '';
		}
	}
	return out;
}

export function stripThink(text: string): string {
	return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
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

/** True when the model returned a tool/function call instead of an answer. */
export function isFunctionCallLeak(value: unknown): boolean {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const v = value as IDataObject;
	return typeof v.name === 'string' && ('arguments' in v || 'parameters' in v) && !('answer' in v);
}
