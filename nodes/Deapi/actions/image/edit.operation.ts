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
import { cardFeature, cardNumber, cardString, findModelCard } from '../../helpers/models';

/** Inference steps each model accepts: FLUX.2 Klein runs a fixed 4, Qwen-Image-Edit 1-50 (default 40). */
const DEFAULT_STEPS: Record<string, number> = {
	Flux_2_Klein_4B_BF16: 4,
	QwenImageEdit_Plus_NF4: 40,
};

/** Built-in model list: shown when the catalogue (GET /models) cannot be read. */
export const MODEL_OPTIONS: INodePropertyOptions[] = [
	{
		name: 'FLUX.2 Klein 4B BF16',
		value: 'Flux_2_Klein_4B_BF16',
	},
	{
		name: 'Qwen-Image-Edit Plus',
		value: 'QwenImageEdit_Plus_NF4',
	},
];

const properties: INodeProperties[] = [
	{
		displayName: 'Prompt',
		name: 'prompt',
		type: 'string',
		required: true,
		placeholder: 'e.g. Make it look like a watercolor painting',
		description: 'What to change in the image',
		default: '',
		typeOptions: {
			rows: 2,
		},
	},
	{
		displayName: 'Input Data Field Name',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		default: 'data',
		placeholder: 'e.g. data',
		description:
			'The name of the binary field containing the source image. Supported formats: JPG, JPEG, PNG, GIF, BMP, WebP. Max 10 MB.',
	},
	{
		displayName: 'Model Name or ID',
		name: 'model',
		type: 'options',
		description:
			'The model to use for image editing. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		typeOptions: {
			loadOptionsMethod: 'getImageEditModels',
		},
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
				description: 'Elements to avoid (used by Qwen-Image-Edit; FLUX.2 Klein ignores it)',
				default: '',
			},
			{
				displayName: 'Seed',
				name: 'seed',
				type: 'number',
				description: 'Random seed. -1 picks a random one.',
				default: -1,
				typeOptions: {
					numberPrecision: 0,
				},
			},
			{
				displayName: 'Steps',
				name: 'steps',
				type: 'number',
				description:
					'Number of inference steps for Qwen-Image-Edit (1-50). FLUX.2 Klein always runs 4 steps.',
				default: 40,
				typeOptions: {
					minValue: 1,
					maxValue: 50,
					numberPrecision: 0,
				},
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
		operation: ['edit'],
		resource: ['image'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const prompt = this.getNodeParameter('prompt', i) as string;
	const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
	const model = this.getNodeParameter('model', i) as string;
	const options = this.getNodeParameter('options', i);

	// FLUX.2 Klein accepts exactly 4 steps, so the option only applies to Qwen-Image-Edit
	let quality: string | undefined;
	let steps: number | undefined =
		model === 'Flux_2_Klein_4B_BF16'
			? DEFAULT_STEPS[model]
			: ((options.steps as number | undefined) ?? DEFAULT_STEPS[model] ?? 40);

	// A model the node has no built-in settings for: a fixed step count from its card wins
	if (!MODEL_OPTIONS.some((option) => option.value === model)) {
		const card = await findModelCard(this, ['img2img'], model);
		const minSteps = cardNumber(card, 'limits', 'min_steps');
		const maxSteps = cardNumber(card, 'limits', 'max_steps');
		if (cardFeature(card, 'supports_steps') === false) {
			steps = undefined;
		} else if (minSteps !== undefined && minSteps === maxSteps) {
			steps = minSteps;
		} else if (options.steps === undefined) {
			steps = cardNumber(card, 'defaults', 'steps') ?? steps;
		}
		if (cardFeature(card, 'supports_quality')) {
			quality = cardString(card, 'quality');
		}
	}

	let seed = options.seed as number | undefined;
	if (seed == null || seed === -1) {
		seed = Math.floor(Math.random() * 4_294_967_296);
	}

	const webhookUrl = await waitForWebhook(this, i, (options.waitTimeout as number) ?? 60);

	const { fileContent, contentType, filename } = await getBinaryDataFile(
		this,
		i,
		binaryPropertyName,
	);

	await apiMultipartRequest.call(this, '/images/edits', {
		prompt,
		image: { filename: filename || 'image', contentType, content: fileContent },
		model,
		negative_prompt: (options.negativePrompt as string) || undefined,
		steps,
		quality,
		seed,
		webhook_url: webhookUrl,
	});

	// The webhook() method resumes the execution with the edited image
	return [
		{
			...this.getInputData()[i],
			pairedItem: { item: i },
		},
	];
}
