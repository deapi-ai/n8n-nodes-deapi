import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	updateDisplayOptions,
} from 'n8n-workflow';

import { apiRequest } from '../../transport';
import { getBinaryDataFile } from '../../helpers/binary-data';
import { generateFormdataBody } from '../../helpers/formdata';
import type { PromptEnhancementRequest } from '../../helpers/interfaces';
import { unwrapResponse } from '../../helpers/response';

const properties: INodeProperties[] = [
	{
		displayName: 'Prompt',
		name: 'prompt',
		type: 'string',
		required: true,
		placeholder: 'e.g. A cinematic video sequence',
		description: 'A prompt to boost for video generation',
		default: '',
		typeOptions: {
			rows: 1,
		},
	},
	{
		displayName: 'Target Model',
		name: 'targetModel',
		type: 'options',
		description: 'The video model the prompt is written for. The booster follows its prompt guide.',
		options: [
			{
				name: 'LTX-2.3 22B Distilled INT8',
				value: 'Ltx2_3_22B_Dist_INT8',
			},
			{
				name: 'LTX-Video-0.9.8 13B',
				value: 'Ltxv_13B_0_9_8_Distilled_FP8',
			},
		],
		default: 'Ltx2_3_22B_Dist_INT8',
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Negative Prompt',
				name: 'negativePrompt',
				type: 'string',
				placeholder: 'e.g. blur, darkness, noise',
				description: 'A negative prompt to boost',
				default: '',
				typeOptions: {
					rows: 1,
				},
			},
			{
				displayName: 'Input Data Field Name',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				placeholder: 'e.g. data',
				description:
					'The name of the binary field containing a reference image (for image-to-video prompts)',
			},
		],
	},
];

const displayOptions = {
	show: {
		operation: ['boostVideo'],
		resource: ['prompt'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const prompt = this.getNodeParameter('prompt', i) as string;
	const targetModel = this.getNodeParameter('targetModel', i, 'Ltx2_3_22B_Dist_INT8') as string;
	const options = this.getNodeParameter('options', i);
	const negativePrompt = options.negativePrompt as string | undefined;
	const refImage = options.binaryPropertyName as string | undefined;

	let image: PromptEnhancementRequest['image'];
	if (refImage) {
		const { fileContent, contentType, filename } = await getBinaryDataFile(this, i, refImage);
		image = { filename: filename || 'file', contentType, content: fileContent };
	}

	const request: PromptEnhancementRequest = {
		prompt,
		type: 'videos.generations',
		model_slug: targetModel,
		negative_prompt: negativePrompt || undefined,
		image,
	};

	const boundary = `----n8nFormBoundary${Date.now()}`;
	const body = generateFormdataBody(boundary, request);

	const response = await apiRequest.call(this, 'POST', '/prompts/enhancements', {
		headers: {
			'Content-Type': `multipart/form-data; boundary=${boundary}`,
		},
		option: {
			body,
			json: false,
		},
	});

	return [
		{
			json: unwrapResponse(response),
			pairedItem: {
				item: i,
			},
		},
	];
}
