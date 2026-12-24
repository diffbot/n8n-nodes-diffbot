import { describe, expect, it } from 'vitest';
import type { INodeProperties } from 'n8n-workflow';
import pkg from '../package.json';
import { PAGE_TYPES } from '../nodes/Diffbot/actions/page/extract.operation';
import codex from '../nodes/Diffbot/Diffbot.node.json';
import { Diffbot } from '../nodes/Diffbot/Diffbot.node';
import { VERSION } from '../nodes/Diffbot/version';

const { description } = new Diffbot();

describe('node description', () => {
	it('is usable as a tool and uses the diffbotApi credential', () => {
		expect(description.usableAsTool).toBe(true);
		expect(description.credentials?.[0].name).toBe('diffbotApi');
	});
	it('has 7 resources with exactly one operation each', () => {
		const resource = description.properties.find((p) => p.name === 'resource');
		const resources = (resource?.options ?? []).map((o) => (o as { value: string }).value);
		expect(resources).toHaveLength(7);
		for (const r of resources) {
			const ops = description.properties.filter(
				(p) => p.name === 'operation' && p.displayOptions?.show?.resource?.includes(r),
			);
			expect(ops).toHaveLength(1);
			expect(ops[0].options).toHaveLength(1);
		}
	});
	it('offers exactly the allowlisted page types', () => {
		const pageType = description.properties.find((p) => p.name === 'pageType');
		const values = (pageType?.options ?? []).map((o) => (o as { value: string }).value);
		expect([...values].sort()).toEqual([...PAGE_TYPES].sort());
	});
	it('gives every operation an action', () => {
		for (const p of description.properties.filter((p) => p.name === 'operation')) {
			for (const o of p.options ?? []) expect((o as { action?: string }).action).toBeTruthy();
		}
	});
	it('describes every input', () => {
		const check = (p: INodeProperties) => {
			if (
				['notice', 'collection', 'fixedCollection'].includes(p.type) ||
				['resource', 'operation'].includes(p.name)
			)
				return;
			expect(p.description, p.name).toBeTruthy();
		};
		for (const p of description.properties) {
			check(p);
			if (p.type === 'collection') {
				for (const o of p.options as INodeProperties[]) expect(o.description, o.name).toBeTruthy();
			}
		}
	});
	it('keeps versions and codex in sync', () => {
		expect(VERSION).toBe(pkg.version);
		expect(codex.node).toBe(`${pkg.name}.${description.name}`);
	});
});
