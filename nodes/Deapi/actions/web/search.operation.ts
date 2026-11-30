import {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	updateDisplayOptions,
} from 'n8n-workflow';

import { compact, includeField, toList, toWebItems, webRequest } from './common';

const properties: INodeProperties[] = [
	{
		displayName: 'Query',
		name: 'query',
		type: 'string',
		required: true,
		placeholder: 'e.g. latest research on solid-state batteries',
		description: 'What to search for, in natural language',
		default: '',
		typeOptions: {
			rows: 2,
		},
	},
	{
		displayName: 'Mode',
		name: 'mode',
		type: 'options',
		options: [
			{
				name: 'Balanced',
				value: 'balanced',
				description: 'Better-ranked results for research and RAG. Supports summaries.',
			},
			{
				name: 'Quick',
				value: 'quick',
				description:
					'Lowest latency and price, for agent tool calls and fact lookups. No summaries and no Freshness.',
			},
		],
		default: 'balanced',
	},
	{
		displayName: 'Max Results',
		name: 'maxResults',
		type: 'number',
		description: 'Maximum number of results (the API sets the upper bound)',
		default: 10,
		typeOptions: {
			minValue: 1,
			numberPrecision: 0,
		},
	},
	{
		displayName: 'Output',
		name: 'outputMode',
		type: 'options',
		options: [
			{
				name: 'One Item per Result',
				value: 'perResult',
			},
			{
				name: 'Single Item',
				value: 'single',
				description: 'One item with request_id, call_cost and the results array',
			},
		],
		default: 'perResult',
		description:
			'How to return the results. Every item carries request_id and call_cost (USD charged for the whole call).',
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Country',
				name: 'country',
				type: 'string',
				default: '',
				placeholder: 'e.g. PL',
				description:
					'ISO 3166-1 alpha-2 code. A preference, not a filter: it nudges the ranking towards that region.',
			},
			{
				displayName: 'Excerpts Query',
				name: 'excerptsQuery',
				type: 'string',
				default: '',
				description:
					'Steer the excerpts towards a different question than the search query (used with Include Excerpts)',
			},
			{
				displayName: 'Freshness (Hours)',
				name: 'freshnessHours',
				type: 'number',
				default: 24,
				typeOptions: {
					minValue: 0,
					numberPrecision: 0,
				},
				description:
					'Re-fetch a page whose stored copy is older than this; 0 always fetches it live. Balanced mode only.',
			},
			{
				displayName: 'Goal',
				name: 'goal',
				type: 'string',
				default: '',
				placeholder: 'e.g. I need peer-reviewed sources from the last year',
				description: 'What the results are for. Helps rank them; it is not searched for itself.',
			},
			{
				displayName: 'Include Excerpts',
				name: 'includeExcerpts',
				type: 'boolean',
				default: false,
				description: 'Whether to return the passages most relevant to the query',
			},
			{
				displayName: 'Include Summary',
				name: 'includeSummary',
				type: 'boolean',
				default: false,
				description: 'Whether to return an AI-written summary of each result (Balanced mode only)',
			},
			{
				displayName: 'Include Text',
				name: 'includeText',
				type: 'boolean',
				default: false,
				description: 'Whether to return each page as clean text',
			},
			{
				displayName: 'Only Domains',
				name: 'onlyDomains',
				type: 'string',
				default: '',
				placeholder: 'e.g. deapi.ai, docs.deapi.ai',
				description: 'Return results from these hostnames only (comma-separated, no scheme or path)',
			},
			{
				displayName: 'Published After',
				name: 'publishedAfter',
				type: 'dateTime',
				default: '',
				description: 'Only pages published on or after this date',
			},
			{
				displayName: 'Published Before',
				name: 'publishedBefore',
				type: 'dateTime',
				default: '',
				description: 'Only pages published on or before this date',
			},
			{
				displayName: 'Skip Domains',
				name: 'skipDomains',
				type: 'string',
				default: '',
				placeholder: 'e.g. example.com',
				description: 'Never return results from these hostnames (comma-separated)',
			},
			{
				displayName: 'Summary Query',
				name: 'summaryQuery',
				type: 'string',
				default: '',
				description: 'Focus the summaries on a question (used with Include Summary)',
			},
			{
				displayName: 'Text Max Length',
				name: 'textMaxLength',
				type: 'number',
				default: 0,
				typeOptions: {
					minValue: 0,
					numberPrecision: 0,
				},
				description:
					'Maximum characters of text per page (used with Include Text). 0 uses the API default.',
			},
		],
	},
];

const displayOptions = {
	show: {
		operation: ['search'],
		resource: ['web'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

/** Builds the POST /web/search body from the node parameters (only the fields that are set). */
export function buildSearchBody(
	query: string,
	mode: string,
	limit: number | undefined,
	options: IDataObject,
): IDataObject {
	const include = compact({
		text: includeField(
			options.includeText as boolean | undefined,
			'max_length',
			options.textMaxLength as number | undefined,
		),
		excerpts: includeField(
			options.includeExcerpts as boolean | undefined,
			'query',
			options.excerptsQuery as string | undefined,
		),
		summary: includeField(
			options.includeSummary as boolean | undefined,
			'query',
			options.summaryQuery as string | undefined,
		),
		freshness_hours: options.freshnessHours as number | undefined,
	});

	const onlyDomains = toList(options.onlyDomains);
	const skipDomains = toList(options.skipDomains);

	return compact({
		query,
		mode,
		limit,
		goal: (options.goal as string) || undefined,
		only_domains: onlyDomains.length ? onlyDomains : undefined,
		skip_domains: skipDomains.length ? skipDomains : undefined,
		published_after: (options.publishedAfter as string) || undefined,
		published_before: (options.publishedBefore as string) || undefined,
		country: (options.country as string) || undefined,
		include: Object.keys(include).length ? include : undefined,
	});
}

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const query = this.getNodeParameter('query', i) as string;
	const mode = this.getNodeParameter('mode', i, 'balanced') as string;
	const limit = this.getNodeParameter('maxResults', i, 10) as number;
	const outputMode = this.getNodeParameter('outputMode', i, 'perResult') as 'perResult' | 'single';
	const options = this.getNodeParameter('options', i, {}) as IDataObject;

	const response = await webRequest.call(
		this,
		'/web/search',
		buildSearchBody(query, mode, limit, options),
		i,
	);

	return toWebItems(response, outputMode, i);
}
