import { mockDeep } from 'jest-mock-extended';
import type { IExecuteFunctions, IHttpRequestOptions, INode } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import * as web from './index';
import { buildSearchBody } from './search.operation';

const node: INode = {
	id: '1',
	name: 'deAPI',
	type: 'n8n-nodes-deapi.deapi',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

function createContext(params: Record<string, unknown>, response: unknown) {
	const ctx = mockDeep<IExecuteFunctions>();
	(ctx.getNodeParameter as jest.Mock).mockImplementation(
		(name: string, _i: number, fallback?: unknown) => (name in params ? params[name] : fallback),
	);
	ctx.getNode.mockReturnValue(node);
	ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(response);
	return ctx;
}

function lastRequest(ctx: ReturnType<typeof createContext>): IHttpRequestOptions {
	const calls = ctx.helpers.httpRequestWithAuthentication.mock.calls;
	return calls[calls.length - 1][1] as IHttpRequestOptions;
}

const searchResponse = {
	request_id: 'req-1',
	cost: 0.012,
	results: [
		{ url: 'https://a.example', title: 'A', text: 'Alpha' },
		{ url: 'https://b.example', title: 'B' },
	],
};

describe('Web › Search', () => {
	it('should post the query and return one item per result with the call cost', async () => {
		const ctx = createContext(
			{ query: 'solid-state batteries', mode: 'quick', maxResults: 5, options: {} },
			searchResponse,
		);

		const items = await web.search.execute.call(ctx, 0);

		const request = lastRequest(ctx);
		expect(request.method).toBe('POST');
		expect(request.url).toBe('https://api.deapi.ai/api/v2/web/search');
		expect(request.body).toEqual({ query: 'solid-state batteries', mode: 'quick', limit: 5 });
		expect(items).toEqual([
			{
				json: {
					url: 'https://a.example',
					title: 'A',
					text: 'Alpha',
					position: 1,
					request_id: 'req-1',
					call_cost: 0.012,
				},
				pairedItem: { item: 0 },
			},
			{
				json: { url: 'https://b.example', title: 'B', position: 2, request_id: 'req-1', call_cost: 0.012 },
				pairedItem: { item: 0 },
			},
		]);
	});

	it('should return a single item when asked', async () => {
		const ctx = createContext(
			{ query: 'q', outputMode: 'single', options: {} },
			searchResponse,
		);

		const items = await web.search.execute.call(ctx, 0);

		expect(items).toEqual([
			{
				json: { request_id: 'req-1', call_cost: 0.012, results: searchResponse.results },
				pairedItem: { item: 0 },
			},
		]);
	});

	it('should keep the cost when there are no results', async () => {
		const ctx = createContext({ query: 'q', options: {} }, { request_id: 'r', cost: 0.0048, results: [] });

		const items = await web.search.execute.call(ctx, 0);

		expect(items).toEqual([
			{ json: { request_id: 'r', call_cost: 0.0048, results: [] }, pairedItem: { item: 0 } },
		]);
	});

	it('should build filters and the include object from the options', () => {
		expect(
			buildSearchBody('q', 'balanced', 10, {
				goal: 'recent sources',
				onlyDomains: 'deapi.ai, docs.deapi.ai',
				skipDomains: '',
				country: 'PL',
				includeText: true,
				textMaxLength: 2000,
				includeExcerpts: true,
				includeSummary: true,
				summaryQuery: 'What is new?',
				freshnessHours: 0,
			}),
		).toEqual({
			query: 'q',
			mode: 'balanced',
			limit: 10,
			goal: 'recent sources',
			only_domains: ['deapi.ai', 'docs.deapi.ai'],
			country: 'PL',
			include: {
				text: { max_length: 2000 },
				excerpts: true,
				summary: { query: 'What is new?' },
				freshness_hours: 0,
			},
		});
	});

	it('should report a 404 as limited availability', async () => {
		const ctx = createContext({ query: 'q', options: {} }, undefined);
		ctx.helpers.httpRequestWithAuthentication.mockRejectedValue(
			Object.assign(new Error('Not Found'), { httpCode: '404' }),
		);

		const error = await web.search.execute.call(ctx, 0).catch((e: Error) => e);

		expect(error).toBeInstanceOf(NodeApiError);
		expect((error as NodeApiError).message).toBe(
			'Web search is in limited availability; accounts without access get a 404.',
		);
		expect((error as NodeApiError).httpCode).toBe('404');
	});
});

describe('Web › Get Contents', () => {
	const contentsResponse = {
		request_id: 'req-2',
		cost: 0.0024,
		results: [
			{ url: 'https://deapi.ai', status: 'ok', title: 'deAPI', text: 'One API' },
			{ url: 'https://deapi.ai/missing', status: 'not_found' },
			{ url: 'https://unreachable.example/page', status: 'unknown', reason: 'fetch_failed' },
		],
	};

	it('should read the URLs and keep every page status, including unknown with its reason', async () => {
		const ctx = createContext(
			{
				urls: 'https://deapi.ai\nhttps://deapi.ai/missing, https://unreachable.example/page',
				includeText: true,
				includeSummary: true,
				options: { textMaxLength: 2000, summaryQuery: 'What does it offer?' },
			},
			contentsResponse,
		);

		const items = await web.getContents.execute.call(ctx, 0);

		const request = lastRequest(ctx);
		expect(request.url).toBe('https://api.deapi.ai/api/v2/web/contents');
		expect(request.body).toEqual({
			urls: ['https://deapi.ai', 'https://deapi.ai/missing', 'https://unreachable.example/page'],
			text: { max_length: 2000 },
			summary: { query: 'What does it offer?' },
		});
		expect(items.map((item) => item.json.status)).toEqual(['ok', 'not_found', 'unknown']);
		expect(items[2].json).toEqual({
			url: 'https://unreachable.example/page',
			status: 'unknown',
			reason: 'fetch_failed',
			position: 3,
			request_id: 'req-2',
			call_cost: 0.0024,
		});
	});

	it('should accept an array of URLs from an expression', async () => {
		const ctx = createContext(
			{ urls: ['https://a.example', 'https://b.example'], options: {} },
			contentsResponse,
		);

		await web.getContents.execute.call(ctx, 0);

		expect(lastRequest(ctx).body).toEqual({
			urls: ['https://a.example', 'https://b.example'],
			text: true,
		});
	});

	it('should refuse a request without URLs or without any content type', async () => {
		const noUrls = createContext({ urls: ' ', options: {} }, contentsResponse);
		await expect(web.getContents.execute.call(noUrls, 0)).rejects.toThrow('No URLs given');

		const nothing = createContext(
			{ urls: 'https://a.example', includeText: false, options: {} },
			contentsResponse,
		);
		await expect(web.getContents.execute.call(nothing, 0)).rejects.toMatchObject({
			message: 'No page content selected',
			description: 'Turn on at least one of Include Text, Include Excerpts or Include Summary.',
		});
		expect(nothing.helpers.httpRequestWithAuthentication).not.toHaveBeenCalled();
	});
});
