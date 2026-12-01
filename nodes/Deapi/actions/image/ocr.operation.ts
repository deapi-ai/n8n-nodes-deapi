import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	INodePropertyOptions,
	updateDisplayOptions,
} from 'n8n-workflow';

import { apiMultipartRequest } from '../../transport';
import { getBinaryDataFile } from '../../helpers/binary-data';
import { waitForWebhook } from '../../helpers/wait';

/** Built-in model list: shown when the catalogue (GET /models) cannot be read. */
export const MODEL_OPTIONS: INodePropertyOptions[] = [
	{
		name: 'LightOnOCR-3 4B',
		value: 'LightOnOcr_3_4B_Q8',
	},
];

const properties: INodeProperties[] = [
	{
		displayName: 'Input Data Field Name',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		default: 'data',
		placeholder: 'e.g. data',
		description:
			'The name of the binary field containing the image. Supported formats: JPG, JPEG, PNG, GIF, BMP, WebP. Max 10 MB.',
	},
	{
		displayName: 'Model Name or ID',
		name: 'model',
		type: 'options',
		description:
			'The model to use for text extraction. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		typeOptions: {
			loadOptionsMethod: 'getOcrModels',
		},
		default: 'LightOnOcr_3_4B_Q8',
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Language',
				name: 'language',
				type: 'string',
				default: '',
				placeholder: 'e.g. en',
				description: 'Language code of the text in the image. Leave empty to detect it.',
			},
			{
				displayName: 'Output Format',
				name: 'format',
				type: 'options',
				options: [
					{
						name: 'Text',
						value: 'text',
					},
					{
						name: 'JSON',
						value: 'json',
					},
				],
				default: 'text',
				description: 'Format of the extracted text',
			},
			{
				displayName: 'Wait Timeout',
				name: 'waitTimeout',
				type: 'number',
				description: 'Maximum time to wait for completion in seconds',
				default: 60,
				typeOptions: {
					minValue: 30,
					maxValue: 240,
					numberPrecision: 0,
				},
			},
		],
	},
];

const displayOptions = {
	show: {
		operation: ['ocr'],
		resource: ['image'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
	const model = this.getNodeParameter('model', i) as string;
	const options = this.getNodeParameter('options', i);

	const webhookUrl = await waitForWebhook(this, i, (options.waitTimeout as number) ?? 60);

	const { fileContent, contentType, filename } = await getBinaryDataFile(
		this,
		i,
		binaryPropertyName,
	);

	await apiMultipartRequest.call(this, '/images/ocr', {
		image: { filename: filename || 'image', contentType, content: fileContent },
		model,
		language: (options.language as string) || undefined,
		format: (options.format as string) || undefined,
		return_result_in_response: true,
		webhook_url: webhookUrl,
	});

	// The webhook() method resumes the execution with the extracted text
	return [
		{
			...this.getInputData()[i],
			pairedItem: { item: i },
		},
	];
}
