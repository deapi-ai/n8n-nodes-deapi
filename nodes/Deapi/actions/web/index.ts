import type { INodeProperties } from 'n8n-workflow';

import * as getContents from './getContents.operation';
import * as search from './search.operation';

export { getContents, search };

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Get Contents',
				value: 'getContents',
				action: 'Get the contents of web pages',
				description: 'Reads known pages as clean text, excerpts or a summary',
			},
			{
				name: 'Search',
				value: 'search',
				action: 'Search the web',
				description: 'Searches the live web; optionally returns page text, excerpts and summaries',
			},
		],
		default: 'search',
		displayOptions: {
			show: {
				resource: ['web'],
			},
		},
	},
	...getContents.description,
	...search.description,
];
