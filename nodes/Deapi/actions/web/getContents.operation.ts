import {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	NodeOperationError,
	updateDisplayOptions,
} from 'n8n-workflow';

import { compact, includeField, toList, toWebItems, webRequest } from './common';

const properties: INodeProperties[] = [
	{
		displayName: 'URLs',
		name: 'urls',
		type: 'string',
		required: true,
		placeholder: 'e.g. https://deapi.ai, https://docs.deapi.ai',
		description:
			'Pages to read: http(s) URLs separated by commas or new lines, or an expression that returns an array',
		default: '',
		typeOptions: {
			rows: 2,
		},
	},
	{
		displayName: 'Include Text',
		name: 'includeText',
		type: 'boolean',
		default: true,
		description: 'Whether to return each page as clean text',
	},
	{
		displayName: 'Include Excerpts',
		name: 'includeExcerpts',
		type: 'boolean',
		default: false,
		description: 'Whether to return the most relevant passages of each page',
	},
	{
		displayName: 'Include Summary',
		name: 'includeSummary',
		type: 'boolean',
		default: false,
		description: 'Whether to return an AI-written summary of each page',
	},
	{
		displayName: 'Output',
		name: 'outputMode',
		type: 'options',
		options: [
			{
				name: 'One Item per Page',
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
			'How to return the pages. Every item carries request_id and call_cost (USD charged for the whole call); each page has a status, and pages that could not be read are not charged.',
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Excerpts Query',
				name: 'excerptsQuery',
				type: 'string',
				default: '',
				description: 'What the excerpts should be about (used with Include Excerpts)',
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
					'Re-fetch a page whose stored copy is older than this; 0 always fetches it live',
			},
			{
				displayName: 'Summary Query',
				name: 'summaryQuery',
				type: 'string',
				default: '',
				description: 'Focus the summary on a question (used with Include Summary)',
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
		operation: ['getContents'],
		resource: ['web'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

/** Builds the POST /web/contents body (only the fields that are set). */
export function buildContentsBody(
	urls: string[],
	includeText: boolean,
	includeExcerpts: boolean,
	includeSummary: boolean,
	options: IDataObject,
): IDataObject {
	return compact({
		urls,
		text: includeField(includeText, 'max_length', options.textMaxLength as number | undefined),
		excerpts: includeField(includeExcerpts, 'query', options.excerptsQuery as string | undefined),
		summary: includeField(includeSummary, 'query', options.summaryQuery as string | undefined),
		freshness_hours: options.freshnessHours as number | undefined,
	});
}

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const urls = toList(this.getNodeParameter('urls', i));
	const includeText = this.getNodeParameter('includeText', i, true) as boolean;
	const includeExcerpts = this.getNodeParameter('includeExcerpts', i, false) as boolean;
	const includeSummary = this.getNodeParameter('includeSummary', i, false) as boolean;
	const outputMode = this.getNodeParameter('outputMode', i, 'perResult') as 'perResult' | 'single';
	const options = this.getNodeParameter('options', i, {}) as IDataObject;

	if (urls.length === 0) {
		throw new NodeOperationError(this.getNode(), 'No URLs given', { itemIndex: i });
	}
	if (!includeText && !includeExcerpts && !includeSummary) {
		throw new NodeOperationError(
			this.getNode(),
			'No page content selected',
			{
				itemIndex: i,
				description: 'Turn on at least one of Include Text, Include Excerpts or Include Summary.',
			},
		);
	}

	const response = await webRequest.call(
		this,
		'/web/contents',
		buildContentsBody(urls, includeText, includeExcerpts, includeSummary, options),
		i,
	);

	// Pages that could not be read keep their `status` (and `reason` for `unknown`) in the output
	return toWebItems(response, outputMode, i);
}
