import { describe, expect, it } from 'vitest';
import { clampInt, normalizeUrl, parseMaxCharacters } from '../nodes/Diffbot/utils';

describe('clampInt', () => {
	it.each([
		[-1, 1],
		[0, 1],
		[2.5, 2],
		[1e6, 50],
		['7', 7],
		['', 5],
		['  ', 5],
		['abc', 5],
		[undefined, 5],
		[null, 5],
		[Infinity, 5],
	])('%j -> %i', (value, expected) => {
		expect(clampInt(value, 5, 1, 50)).toBe(expected);
	});
});

describe('parseMaxCharacters', () => {
	it.each([
		[0, 0],
		[10, 10],
		[0.5, 1],
		[-1, 20000],
		['', 20000],
		['abc', 20000],
	])('%j -> %i', (value, expected) => {
		expect(parseMaxCharacters(value)).toBe(expected);
	});
});

describe('normalizeUrl', () => {
	it.each([
		'diffbot.com/company',
		'http://example.com:8080/a?b=1',
		'https://8.8.8.8/',
		'https://172.32.0.1/',
		'https://[2606:4700:4700::1111]/',
		'https://fcbarcelona.com/',
		'https://internal.example.com/',
	])('accepts %s', (url) => {
		expect(() => normalizeUrl(url)).not.toThrow();
	});

	it.each(['https://user:pass@example.com/', 'https://user@example.com/', 'mailto:a@b.com'])(
		'rejects userinfo in %s',
		(url) => {
			expect(() => normalizeUrl(url)).toThrow('username or password');
		},
	);

	it.each([
		'localhost:3000',
		'http://LOCALHOST./x',
		'http://app.localhost/',
		'http://printer.local/',
		'http://db.internal/',
		'http://127.0.0.1/',
		'http://2130706433/',
		'http://0.0.0.0/',
		'http://10.1.2.3/',
		'http://172.16.0.1/',
		'http://192.168.1.1/',
		'http://169.254.169.254/latest',
		'http://[::1]/',
		'http://[::]/',
		'http://[fd00::1]/',
		'http://[fe80::1]/',
		'http://[::ffff:127.0.0.1]/',
	])('rejects the private host in %s', (url) => {
		expect(() => normalizeUrl(url)).toThrow('public host');
	});
});
