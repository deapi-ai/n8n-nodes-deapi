import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	INodePropertyOptions,
	NodeOperationError,
	updateDisplayOptions,
} from 'n8n-workflow';

import type { TextToVideoRequest, ImageToVideoRequest } from '../../helpers/interfaces';
import { apiRequest } from '../../transport';
import { getBinaryDataFile } from '../../helpers/binary-data';
import { generateFormdataBody } from '../../helpers/formdata';
import { cardFeature, cardNumber, findModelCard } from '../../helpers/models';

/** Built-in model list: shown when the catalogue (GET /models) cannot be read. */
export const MODEL_OPTIONS: INodePropertyOptions[] = [
	{
		name: 'LTX-2.5 22B Distilled INT8',
		value: 'Ltx2_5_22B_Dist_INT8',
	},
	{
		name: 'LTX-Video-0.9.8 13B',
		value: 'Ltxv_13B_0_9_8_Distilled_FP8',
	},
	{
		name: 'LTX-2.3 22B Distilled INT8',
		value: 'Ltx2_3_22B_Dist_INT8',
	},
];

const properties: INodeProperties[] = [
	{
		displayName: 'Source',
		name: 'source',
		type: 'options',
		required: true,
		description: 'Generate video from text prompt only or from image(s)',
		options: [
			{
				name: 'Text Prompt',
				value: 'text',
				description: 'Generate a video from a text description only',
			},
			{
				name: 'Image(s)',
				value: 'image',
				description: 'Generate a video using first frame image (and optionally last frame)',
			},
		],
		default: 'text',
	},
	{
		displayName: 'Prompt',
		name: 'prompt',
		type: 'string',
		required: true,
		placeholder: 'e.g. A beautiful sunset over mountains',
		description: 'A text description of the desired video',
		default: '',
		typeOptions: {
			rows: 2,
		},
	},
	{
		displayName: 'Input Data Field Name for First Frame',
		name: 'firstFrame',
		type: 'string',
		default: 'data',
		required: true,
		placeholder: 'e.g. data',
		description: 'The name of the binary field containing the first frame',
		displayOptions: {
			show: {
				source: ['image'],
			},
		},
	},
	// n8n does not save parameters left at their default, so node version 1 keeps LTX-2.3 as the default:
	// workflows saved with it stay on LTX-2.3. New nodes (version 1.1) default to LTX-2.5.
	{
		displayName: 'Model Name or ID',
		name: 'model',
		type: 'options',
		description:
			'The model to use for video generation. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		typeOptions: {
			loadOptionsMethod: 'getVideoGenerationModels',
			loadOptionsDependsOn: ['source'],
		},
		default: 'Ltx2_3_22B_Dist_INT8',
		required: true,
		displayOptions: {
			show: {
				'@version': [1],
			},
		},
	},
	{
		displayName: 'Model Name or ID',
		name: 'model',
		type: 'options',
		description:
			'The model to use for video generation. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		typeOptions: {
			loadOptionsMethod: 'getVideoGenerationModels',
			loadOptionsDependsOn: ['source'],
		},
		default: 'Ltx2_5_22B_Dist_INT8',
		required: true,
		displayOptions: {
			show: {
				'@version': [{ _cnd: { gte: 1.1 } }],
			},
		},
	},
	{
		displayName: 'Ratio',
		name: 'ratio',
		type: 'options',
		description: 'Aspect ratio of the generated video',
		required: true,
		options: [
			{
				name: 'Square',
				value: 'square',
			},
			{
				name: 'Landscape',
				value: 'landscape',
			},
			{
				name: 'Portrait',
				value: 'portrait',
			},
		],
		default: 'landscape',
		noDataExpression: true,
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Frames',
				name: 'Ltx1Frames',
				type: 'number',
				description: 'Number of video frames to generate',
				typeOptions: {
					maxValue: 120,
					minValue: 30,
					numberPrecision: 0,
				},
				displayOptions: {
					show: {
						'/model': ['Ltxv_13B_0_9_8_Distilled_FP8'],
					},
				},
				default: 120,
			},
			{
				displayName: 'Frames',
				name: 'Ltx2Frames',
				type: 'number',
				description: 'Number of video frames to generate',
				typeOptions: {
					maxValue: 241,
					minValue: 49,
					numberPrecision: 0,
				},
				displayOptions: {
					show: {
						'/model': ['Ltx2_5_22B_Dist_INT8', 'Ltx2_3_22B_Dist_INT8'],
					},
				},
				default: 120,
			},
			{
				displayName: 'Input Data Field Name for Last Frame',
				name: 'lastFrame',
				type: 'string',
				default: 'data1',
				placeholder: 'e.g. data',
				description: 'The name of the binary field containing the last frame',
				displayOptions: {
					show: {
						'/source': ['image'],
					},
				},
			},
			{
				displayName: 'Negative Prompt',
				name: 'negativePrompt',
				type: 'string',
				placeholder: 'e.g. blur, darkness, noise',
				description: 'Elements to avoid in the generated video',
				default: '',
				typeOptions: {
					rows: 1,
				},
				displayOptions: {
					show: {
						'/model': ['Ltxv_13B_0_9_8_Distilled_FP8'],
					},
				},
			},
			{
				displayName: 'Resolution',
				name: 'Ltx1LandscapeSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '768x432',
						value: '768x432',
					},
					{
						name: '640x360',
						value: '640x360',
					},
					{
						name: '512x288',
						value: '512x288',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltxv_13B_0_9_8_Distilled_FP8'],
						'/ratio': ['landscape'],
					},
				},
				default: '512x288',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx1PortraitSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '614x768',
						value: '614x768',
					},
					{
						name: '512x640',
						value: '512x640',
					},
					{
						name: '410x512',
						value: '410x512',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltxv_13B_0_9_8_Distilled_FP8'],
						'/ratio': ['portrait'],
					},
				},
				default: '410x512',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx1SquareSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '768x768',
						value: '768x768',
					},
					{
						name: '512x512',
						value: '512x512',
					},
					{
						name: '256x256',
						value: '256x256',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltxv_13B_0_9_8_Distilled_FP8'],
						'/ratio': ['square'],
					},
				},
				default: '512x512',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx25LandscapeSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '1344x768',
						value: '1344x768',
					},
					{
						name: '1024x576',
						value: '1024x576',
					},
					{
						name: '896x512',
						value: '896x512',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltx2_5_22B_Dist_INT8'],
						'/ratio': ['landscape'],
					},
				},
				default: '1024x576',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx25PortraitSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '768x1344',
						value: '768x1344',
					},
					{
						name: '768x960',
						value: '768x960',
					},
					{
						name: '576x1024',
						value: '576x1024',
					},
					{
						name: '512x896',
						value: '512x896',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltx2_5_22B_Dist_INT8'],
						'/ratio': ['portrait'],
					},
				},
				default: '576x1024',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx25SquareSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '960x960',
						value: '960x960',
					},
					{
						name: '768x768',
						value: '768x768',
					},
					{
						name: '512x512',
						value: '512x512',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltx2_5_22B_Dist_INT8'],
						'/ratio': ['square'],
					},
				},
				default: '768x768',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx2LandscapeSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '1024x576',
						value: '1024x576',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltx2_3_22B_Dist_INT8'],
						'/ratio': ['landscape'],
					},
				},
				default: '1024x576',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx2PortraitSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '720x900',
						value: '720x900',
					},
					{
						name: '819x1024',
						value: '819x1024',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltx2_3_22B_Dist_INT8'],
						'/ratio': ['portrait'],
					},
				},
				default: '720x900',
			},
			{
				displayName: 'Resolution',
				name: 'Ltx2SquareSize',
				type: 'options',
				description: 'Width and height of the generated video in pixels',
				options: [
					{
						name: '768x768',
						value: '768x768',
					},
					{
						name: '512x512',
						value: '512x512',
					},
					{
						name: '1024x1024',
						value: '1024x1024',
					},
				],
				displayOptions: {
					show: {
						'/model': ['Ltx2_3_22B_Dist_INT8'],
						'/ratio': ['square'],
					},
				},
				default: '768x768',
			},
			{
				displayName: 'Seed',
				name: 'seed',
				type: 'number',
				description: 'Random seed for generation. By default seed is random.',
				typeOptions: {
					// Max 32-bit unsigned number
					maxValue: 4_294_967_295,
					minValue: -1,
					numberPrecision: 0,
				},
				default: -1,
			},
			{
				displayName: 'Wait Timeout',
				name: 'waitTimeout',
				type: 'number',
				description: 'Maximum time to wait for completion in seconds',
				default: 60,
				typeOptions: {
					minValue: 30,
					maxValue: 240, // 4 minutes
					numberPrecision: 0,
				},
			},
		],
	},
];

const displayOptions = {
	show: {
		operation: ['generate'],
		resource: ['video'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	type Model =
		| 'Ltxv_13B_0_9_8_Distilled_FP8'
		| 'Ltx2_19B_Dist_FP8'
		| 'Ltx2_3_22B_Dist_INT8'
		| 'Ltx2_5_22B_Dist_INT8';
	type Ratio = 'square' | 'landscape' | 'portrait';

	const source = this.getNodeParameter('source', i) as 'text' | 'image';
	const prompt = this.getNodeParameter('prompt', i) as string;
	// LTX-2 19B is retired and not in the dropdown; workflows saved with it run on LTX-2.3 22B (same sizes
	// and frames), so the retired id is never sent
	const selectedModel = this.getNodeParameter('model', i) as Model;
	const model: Model = selectedModel === 'Ltx2_19B_Dist_FP8' ? 'Ltx2_3_22B_Dist_INT8' : selectedModel;
	const ratio = this.getNodeParameter('ratio', i) as Ratio;
	const options = this.getNodeParameter('options', i);

	// Frames
	let frames = (options.Ltx1Frames ?? options.Ltx2Frames) as number | undefined;

	// FPS and steps of the built-in models. They get no guidance: the catalogue marks all of them as
	// taking none, and LTX-2.5 and LTX-2.3 as taking no steps either (LTX-Video 0.9.8 runs one fixed step).
	let fps: number, steps: number | undefined;
	// Set only for models without built-in settings whose catalogue card gives one
	let guidance: number | undefined;
	if (model === 'Ltx2_5_22B_Dist_INT8' || model === 'Ltx2_3_22B_Dist_INT8') {
		fps = 24;
		steps = undefined;
	} else {
		fps = 30;
		steps = 1;
	}

	const size = (options.Ltx25SquareSize ??
		options.Ltx25LandscapeSize ??
		options.Ltx25PortraitSize ??
		options.Ltx2SquareSize ??
		options.Ltx2LandscapeSize ??
		options.Ltx2PortraitSize ??
		options.Ltx1SquareSize ??
		options.Ltx1LandscapeSize ??
		options.Ltx1PortraitSize) as string | undefined;

	// Width and height
	let width: number, height: number;
	if (size == null) {
		switch (`${model}-${ratio}`) {
			case 'Ltx2_5_22B_Dist_INT8-square':
				width = 768;
				height = 768;
				break;
			case 'Ltx2_5_22B_Dist_INT8-landscape':
				width = 1024;
				height = 576;
				break;
			case 'Ltx2_5_22B_Dist_INT8-portrait':
				width = 576;
				height = 1024;
				break;
			case 'Ltx2_3_22B_Dist_INT8-square':
				width = 768;
				height = 768;
				break;
			case 'Ltx2_3_22B_Dist_INT8-landscape':
				width = 1024;
				height = 576;
				break;
			case 'Ltx2_3_22B_Dist_INT8-portrait':
				width = 720;
				height = 900;
				break;
			case 'Ltxv_13B_0_9_8_Distilled_FP8-square':
				width = 512;
				height = 512;
				break;
			case 'Ltxv_13B_0_9_8_Distilled_FP8-landscape':
				width = 512;
				height = 288;
				break;
			case 'Ltxv_13B_0_9_8_Distilled_FP8-portrait':
			default:
				width = 288;
				height = 512;
				break;
		}
	} else {
		const parts = size.split('x').map(Number);
		width = parts[0];
		height = parts[1];
		if (parts.length !== 2 || !Number.isFinite(width) || !Number.isFinite(height)) {
			throw new NodeOperationError(
				this.getNode(),
				`Invalid resolution "${size}"`,
				{ itemIndex: i, description: 'Use the WIDTHxHEIGHT format, for example 1024x768.' },
			);
		}
	}

	// A model the node has no built-in settings for (new in the catalogue): use the model's defaults
	if (!MODEL_OPTIONS.some((option) => option.value === model)) {
		const card = await findModelCard(this, [source === 'text' ? 'txt2video' : 'img2video'], model);
		if (size == null) {
			width = cardNumber(card, 'defaults', 'width') ?? width;
			height = cardNumber(card, 'defaults', 'height') ?? height;
		}
		frames = frames ?? cardNumber(card, 'defaults', 'frames');
		fps = cardNumber(card, 'defaults', 'fps') ?? cardNumber(card, 'limits', 'min_fps') ?? fps;
		// Models that refuse steps or guidance (supports_*: false) get none
		steps =
			cardFeature(card, 'supports_steps') === false
				? undefined
				: (cardNumber(card, 'defaults', 'steps') ?? cardNumber(card, 'limits', 'min_steps'));
		guidance =
			cardFeature(card, 'supports_guidance') === false
				? undefined
				: (cardNumber(card, 'defaults', 'guidance') ?? guidance);
	}

	// Negative Prompt
	const negativePrompt = options.negativePrompt as string | undefined;

	// Seed
	let seed = options.seed as number | undefined;
	if (seed == null || seed === -1) {
		seed = Math.floor(Math.random() * 4_294_967_296);
	}

	// Wait Timeout
	const waitTimeout = (options.waitTimeout as number | undefined) ?? 60;

	// Calculate wait time (convert seconds to milliseconds)
	const waitTill = new Date(Date.now() + waitTimeout * 1000);

	// Put execution to wait FIRST - this registers the waiting webhook
	await this.putExecutionToWait(waitTill);

	// Construct the webhook URL for deAPI to call back
	const resumeUrl = this.evaluateExpression('{{ $execution.resumeUrl }}', i) as string;
	const webhookUrl = `${resumeUrl}/webhook`;

	if (source === 'text') {
		// Text-to-video: use JSON body
		const body: TextToVideoRequest = {
			prompt: prompt,
			model: model,
			frames: frames ?? 120,
			width: width,
			height: height,
			negative_prompt: negativePrompt,
			seed: seed,
			steps: steps,
			guidance: guidance,
			fps: fps,
			webhook_url: webhookUrl,
		};

		await apiRequest.call(this, 'POST', '/videos/generations', { body });
	} else {
		// Image-to-video: use multipart form-data
		const firstFrame = this.getNodeParameter('firstFrame', i) as string;

		const { fileContent, contentType, filename } = await getBinaryDataFile(this, i, firstFrame);
		const ff: ImageToVideoRequest['first_frame_image'] = {
			filename: filename || 'file',
			contentType,
			content: fileContent,
		};

		// Last frame (optional)
		const lastFrame = options.lastFrame as string | undefined;
		let lf: ImageToVideoRequest['last_frame_image'] = null;
		if (lastFrame) {
			const { fileContent, contentType, filename } = await getBinaryDataFile(this, i, lastFrame);
			lf = { filename: filename || 'file', contentType, content: fileContent };
		}

		const request: ImageToVideoRequest = {
			prompt: prompt,
			model: model,
			first_frame_image: ff,
			frames: frames ?? 120,
			width: width,
			height: height,
			last_frame_image: lf,
			negative_prompt: negativePrompt ?? null,
			seed: seed,
			steps: steps,
			guidance: guidance,
			fps: fps,
			webhook_url: webhookUrl,
		};

		const boundary = `----n8nFormBoundary${Date.now()}`;
		const body = generateFormdataBody(boundary, request);

		await apiRequest.call(this, 'POST', '/videos/animations', {
			headers: {
				'Content-Type': `multipart/form-data; boundary=${boundary}`,
			},
			option: {
				body,
				json: false,
			},
		});
	}

	// Return the current input data
	// When the webhook is called, the webhook() method will provide the actual output
	return [
		{
			...this.getInputData()[i],
			pairedItem: { item: i },
		},
	];
}
