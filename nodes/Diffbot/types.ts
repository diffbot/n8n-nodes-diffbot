/**
 * Minimal wire types for the Diffbot APIs used by this node.
 * They mirror the shapes in @diffbot/typescript 0.6.0 but are declared locally
 * so the package needs no SDK dependency.
 */
import type { IDataObject } from 'n8n-workflow';

export interface WebSearchResult {
	title?: string;
	url?: string;
	pageUrl?: string;
	content?: string;
	snippet?: string;
	date?: string;
	score?: number;
}

export interface WebSearchResponse {
	search_results?: WebSearchResult[];
}

export interface DqlResponse {
	data?: Array<{ entity?: IDataObject } & IDataObject>;
}

export interface ExtractResponse {
	errorCode?: number;
	error?: string;
	objects?: IDataObject[];
	/** Optional top-level fields requested with `fields`, e.g. links or meta */
	[field: string]: unknown;
}
