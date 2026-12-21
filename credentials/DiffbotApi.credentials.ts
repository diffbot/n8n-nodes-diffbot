import type {
	IAuthenticate,
	ICredentialDataDecryptedObject,
	ICredentialTestRequest,
	ICredentialType,
	IHttpRequestOptions,
	INodeProperties,
	Icon,
} from 'n8n-workflow';

/**
 * Adds the token to requests bound for Diffbot hosts only: `?token=` for the api and kg hosts,
 * a Bearer header for llm.diffbot.com. Requests to any other host are returned untouched.
 */
export async function applyDiffbotAuth(
	credentials: ICredentialDataDecryptedObject,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const token = String(credentials.apiToken ?? '').trim();
	let target: URL;
	try {
		target = new URL(requestOptions.url, requestOptions.baseURL);
	} catch {
		return requestOptions;
	}
	const host = target.hostname.toLowerCase();
	const isDiffbot =
		target.protocol === 'https:' && (host === 'diffbot.com' || host.endsWith('.diffbot.com'));
	if (!isDiffbot || !token) return requestOptions;
	if (host === 'llm.diffbot.com') {
		return {
			...requestOptions,
			headers: { ...requestOptions.headers, Authorization: `Bearer ${token}` },
		};
	}
	return { ...requestOptions, qs: { ...requestOptions.qs, token } };
}

export class DiffbotApi implements ICredentialType {
	name = 'diffbotApi';

	displayName = 'Diffbot API';

	icon: Icon = {
		light: 'file:../icons/diffbot.svg',
		dark: 'file:../icons/diffbot.dark.svg',
	};

	documentationUrl = 'https://github.com/diffbot/n8n-nodes-diffbot#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Your Diffbot API token from app.diffbot.com. It is only sent to diffbot.com hosts.',
		},
	];

	authenticate: IAuthenticate = applyDiffbotAuth;

	// This call is free. Its response body contains tokens, so never log it.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.diffbot.com',
			url: '/v4/account',
			qs: { days: 1 },
		},
	};
}
