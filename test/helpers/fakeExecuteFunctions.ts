import { vi } from 'vitest';
import type { IDataObject, IExecuteFunctions, INode } from 'n8n-workflow';

export const NODE: INode = {
	id: '1',
	name: 'Diffbot',
	type: '@diffbot/n8n-nodes-diffbot.diffbot',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

interface FakeOptions {
	items?: IDataObject[];
	params: IDataObject | IDataObject[];
	responses?: unknown[];
	continueOnFail?: boolean;
	/** null simulates a node without a credential */
	apiToken?: string | null;
}

export function createFake({
	items = [{}],
	params,
	responses = [],
	continueOnFail = false,
	apiToken = 'test-token',
}: FakeOptions) {
	const queue = [...responses];
	const httpMock = vi.fn<(credential: string, options: unknown) => Promise<unknown>>(async () => {
		const next = queue.shift();
		if (next instanceof Error) throw next;
		return next;
	});
	const paramFor = (i: number): IDataObject => (Array.isArray(params) ? (params[i] ?? {}) : params);
	const ctx = {
		getInputData: () => items.map((json) => ({ json })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => {
			const v = paramFor(i)[name] ?? fallback;
			if (v === undefined) throw new Error(`Missing parameter ${name}`);
			return v;
		},
		getNode: () => NODE,
		continueOnFail: () => continueOnFail,
		getCredentials: async () => {
			if (apiToken === null) throw new Error('Node does not have any credentials set');
			return { apiToken };
		},
		helpers: { httpRequestWithAuthentication: httpMock },
	} as unknown as IExecuteFunctions;
	return { ctx, httpMock };
}
