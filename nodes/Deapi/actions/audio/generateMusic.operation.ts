import {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	INodePropertyOptions,
	updateDisplayOptions,
} from 'n8n-workflow';

import { apiRequest } from '../../transport';
import { waitForWebhook } from '../../helpers/wait';
import { cardNumber, findModelCard } from '../../helpers/models';

/** Built-in model list: shown when the catalogue (GET /models) cannot be read. */
export const MODEL_OPTIONS: INodePropertyOptions[] = [
	{
		name: 'ACE-Step 1.5 XL Turbo INT8',
		value: 'AceStep_1_5_XL_Turbo_INT8',
	},
];

const properties: INodeProperties[] = [
	{
		displayName: 'Caption',
		name: 'caption',
		type: 'string',
		required: true,
		placeholder: 'e.g. upbeat electronic dance music with energetic synths',
		description: 'Description of the music to generate (style, mood, instruments)',
		default: '',
		typeOptions: {
			rows: 2,
		},
	},
	{
		displayName: 'Lyrics',
		name: 'lyrics',
		type: 'string',
		description: 'Lyrics to sing. Use [Instrumental] for a track without vocals.',
		default: '[Instrumental]',
		typeOptions: {
			rows: 4,
		},
	},
	{
		displayName: 'Duration (Seconds)',
		name: 'duration',
		type: 'number',
		description: 'Length of the track in seconds',
		default: 30,
		typeOptions: {
			minValue: 10,
			maxValue: 300,
			numberPrecision: 0,
		},
	},
	{
		displayName: 'Model Name or ID',
		name: 'model',
		type: 'options',
		description:
			'The model to use for music generation. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		typeOptions: {
			loadOptionsMethod: 'getMusicModels',
		},
		default: 'AceStep_1_5_XL_Turbo_INT8',
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'BPM',
				name: 'bpm',
				type: 'number',
				description: 'Beats per minute',
				default: 120,
				typeOptions: {
					minValue: 50,
					maxValue: 200,
					numberPrecision: 0,
				},
			},
			{
				displayName: 'Guidance Scale',
				name: 'guidanceScale',
				type: 'number',
				description:
					'Override the guidance scale. By default the model\'s own value from the catalogue is used (the built-in turbo model needs 1).',
				default: 1,
				typeOptions: {
					numberPrecision: 1,
				},
			},
			{
				displayName: 'Inference Steps',
				name: 'inferenceSteps',
				type: 'number',
				description:
					'Override the number of diffusion steps. By default the model\'s own value from the catalogue is used (the built-in turbo model needs 8).',
				default: 8,
				typeOptions: {
					minValue: 1,
					numberPrecision: 0,
				},
			},
			{
				displayName: 'Key and Scale',
				name: 'keyscale',
				type: 'string',
				placeholder: 'e.g. C major',
				description: 'Musical key and scale, for example "C major" or "F# minor"',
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
				displayName: 'Time Signature',
				name: 'timesignature',
				type: 'options',
				options: [
					{ name: '2/4', value: 2 },
					{ name: '3/4', value: 3 },
					{ name: '4/4', value: 4 },
					{ name: '6/8', value: 6 },
				],
				default: 4,
			},
			{
				displayName: 'Vocal Language',
				name: 'vocalLanguage',
				type: 'string',
				placeholder: 'e.g. en',
				description: 'Language code of the lyrics',
				default: '',
			},
			{
				displayName: 'Wait Timeout',
				name: 'waitTimeout',
				type: 'number',
				description: 'Maximum time to wait for completion in seconds',
				default: 180,
				typeOptions: {
					minValue: 30,
					maxValue: 600,
					numberPrecision: 0,
				},
			},
		],
	},
];

/** A value fixed by the model (min = max), else its default, from the model card. */
function pickValue(
	card: Parameters<typeof cardNumber>[0],
	limit: 'steps' | 'guidance',
	defaultKeys: string[],
): number | undefined {
	const min = cardNumber(card, 'limits', `min_${limit}`);
	const max = cardNumber(card, 'limits', `max_${limit}`);
	if (min !== undefined && min === max) {
		return min;
	}
	for (const key of defaultKeys) {
		const value = cardNumber(card, 'defaults', key);
		if (value !== undefined) return value;
	}
	return min;
}

const displayOptions = {
	show: {
		operation: ['generateMusic'],
		resource: ['audio'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const caption = this.getNodeParameter('caption', i) as string;
	const lyrics = this.getNodeParameter('lyrics', i, '[Instrumental]') as string;
	const duration = this.getNodeParameter('duration', i, 30) as number;
	const model = this.getNodeParameter('model', i) as string;
	const options = this.getNodeParameter('options', i);

	// The built-in ACE-Step turbo model runs a fixed 8 steps at guidance 1. For other models the
	// values come from the model's card: a fixed value when min = max, otherwise its default.
	let inferenceSteps = 8;
	let guidanceScale = 1;
	if (!MODEL_OPTIONS.some((option) => option.value === model)) {
		const card = await findModelCard(this, ['txt2music'], model);
		inferenceSteps = pickValue(card, 'steps', ['inference_steps', 'steps']) ?? inferenceSteps;
		guidanceScale = pickValue(card, 'guidance', ['guidance_scale', 'guidance']) ?? guidanceScale;
	}
	inferenceSteps = (options.inferenceSteps as number | undefined) ?? inferenceSteps;
	guidanceScale = (options.guidanceScale as number | undefined) ?? guidanceScale;

	const webhookUrl = await waitForWebhook(this, i, (options.waitTimeout as number) ?? 180);

	const body: IDataObject = {
		caption,
		lyrics: lyrics || '[Instrumental]',
		duration,
		model,
		inference_steps: inferenceSteps,
		guidance_scale: guidanceScale,
		seed: (options.seed as number | undefined) ?? -1,
		format: 'mp3',
		webhook_url: webhookUrl,
	};
	if (options.bpm) body.bpm = options.bpm;
	if (options.keyscale) body.keyscale = options.keyscale;
	if (options.timesignature) body.timesignature = options.timesignature;
	if (options.vocalLanguage) body.vocal_language = options.vocalLanguage;

	await apiRequest.call(this, 'POST', '/audio/music', { body });

	// The webhook() method resumes the execution with the generated track
	return [
		{
			...this.getInputData()[i],
			pairedItem: { item: i },
		},
	];
}
