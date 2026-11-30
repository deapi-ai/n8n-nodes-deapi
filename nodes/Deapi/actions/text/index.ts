import type { INodeProperties } from 'n8n-workflow';

import * as embed from './embed.operation';

export { embed };

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Create Embeddings',
				value: 'embed',
				action: 'Create embeddings',
				description: 'Turns text into embedding vectors for search and RAG',
			},
		],
		default: 'embed',
		displayOptions: {
			show: {
				resource: ['text'],
			},
		},
	},
	...embed.description,
];
