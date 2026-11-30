import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	INodePropertyOptions,
	NodeOperationError,
	updateDisplayOptions,
} from 'n8n-workflow';

import { apiRequest } from '../../transport';
import { waitForWebhook } from '../../helpers/wait';

/** Built-in model list: shown when the catalogue (GET /models) cannot be read. */
export const MODEL_OPTIONS: INodePropertyOptions[] = [
	{
		name: 'BGE M3',
		value: 'Bge_M3_FP16',
	},
];

const properties: INodeProperties[] = [
	{
		displayName: 'Input',
		name: 'input',
		type: 'string',
		required: true,
		placeholder: 'e.g. The quick brown fox',
		description:
			'Text to embed. An expression that returns an array of strings embeds each of them (up to 2048).',
		default: '',
		typeOptions: {
			rows: 2,
		},
	},
	{
		displayName: 'Model Name or ID',
		name: 'model',
		type: 'options',
		description:
			'The embedding model to use. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		typeOptions: {
			loadOptionsMethod: 'getEmbeddingModels',
		},
		default: 'Bge_M3_FP16',
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Wait Timeout',
				name: 'waitTimeout',
				type: 'number',
				description: 'Maximum time to wait for completion in seconds',
				default: 60,
				typeOptions: {
					minValue: 30,
					maxValue: 600,
					numberPrecision: 0,
				},
			},
		],
	},
];

const displayOptions = {
	show: {
		operation: ['embed'],
		resource: ['text'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const input = this.getNodeParameter('input', i) as string | string[];
	const model = this.getNodeParameter('model', i) as string;
	const options = this.getNodeParameter('options', i);

	const isEmpty = Array.isArray(input) ? input.length === 0 : !input;
	if (isEmpty) {
		throw new NodeOperationError(this.getNode(), 'Input is empty', { itemIndex: i });
	}

	const webhookUrl = await waitForWebhook(this, i, (options.waitTimeout as number) ?? 60);

	await apiRequest.call(this, 'POST', '/embeddings', {
		body: {
			input,
			model,
			return_result_in_response: true,
			webhook_url: webhookUrl,
		},
	});

	// The webhook() method resumes the execution with the embeddings in `result`
	return [
		{
			...this.getInputData()[i],
			pairedItem: { item: i },
		},
	];
}
