import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	updateDisplayOptions,
} from 'n8n-workflow';

import type { PromptEnhancementRequest } from '../../helpers/interfaces';
import { apiRequest } from '../../transport';
import { generateFormdataBody } from '../../helpers/formdata';
import { unwrapResponse } from '../../helpers/response';

const properties: INodeProperties[] = [
	{
		displayName: 'Prompt',
		name: 'prompt',
		type: 'string',
		required: true,
		placeholder: 'e.g. Red Bull F1 car from 2025',
		description: 'A prompt to boost for image generation',
		default: '',
		typeOptions: {
			rows: 1,
		},
	},
	{
		displayName: 'Target Model',
		name: 'targetModel',
		type: 'options',
		description: 'The image model the prompt is written for. The booster follows its prompt guide.',
		options: [
			{
				name: 'FLUX.2 Klein 4B BF16',
				value: 'Flux_2_Klein_4B_BF16',
			},
			{
				name: 'Flux.1 Schnell',
				value: 'Flux1schnell',
			},
			{
				name: 'Z-Image-Turbo INT8',
				value: 'ZImageTurbo_INT8',
			},
		],
		default: 'Flux_2_Klein_4B_BF16',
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
		],
	},
];

const displayOptions = {
	show: {
		operation: ['boostImage'],
		resource: ['prompt'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const prompt = this.getNodeParameter('prompt', i) as string;
	const targetModel = this.getNodeParameter('targetModel', i, 'Flux_2_Klein_4B_BF16') as string;
	const options = this.getNodeParameter('options', i);
	const negativePrompt = options.negativePrompt as string | undefined;

	const request: PromptEnhancementRequest = {
		prompt,
		type: 'images.generations',
		model_slug: targetModel,
		negative_prompt: negativePrompt || undefined,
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
