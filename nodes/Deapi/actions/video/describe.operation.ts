import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	updateDisplayOptions,
} from 'n8n-workflow';

import { apiMultipartRequest } from '../../transport';
import { getBinaryDataFile } from '../../helpers/binary-data';
import { waitForWebhook } from '../../helpers/wait';

const properties: INodeProperties[] = [
	{
		displayName: 'Source',
		name: 'source',
		type: 'options',
		required: true,
		description: 'Where to get the video from',
		options: [
			{
				name: 'Video URL',
				value: 'url',
				description: 'Describe a video from a URL (YouTube, X, Twitch, Kick, TikTok, Instagram)',
			},
			{
				name: 'Binary File',
				value: 'binary',
				description: 'Describe a video file from binary data',
			},
		],
		default: 'url',
	},
	{
		displayName: 'Video URL',
		name: 'videoUrl',
		type: 'string',
		required: true,
		placeholder: 'e.g. https://www.youtube.com/watch?v=jNQXAC9IVRw',
		description: 'URL of the video to describe',
		default: '',
		displayOptions: {
			show: {
				source: ['url'],
			},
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
			'The name of the binary field containing the video file. Supported formats: MP4, MPEG, MOV, AVI, WMV, OGG, WebM, MKV.',
		displayOptions: {
			show: {
				source: ['binary'],
			},
		},
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Include Source Metadata',
				name: 'includeMetadata',
				type: 'boolean',
				default: false,
				description:
					'Whether to add the source metadata (title, channel, counts) for URL sources. Paid add-on.',
			},
			{
				displayName: 'Preset',
				name: 'preset',
				type: 'options',
				description: 'Detail level: Fast reads small frames over long windows, Detail large frames over short ones',
				options: [
					{
						name: 'Balanced',
						value: 'balanced',
					},
					{
						name: 'Detail',
						value: 'detail',
					},
					{
						name: 'Fast',
						value: 'fast',
					},
				],
				default: 'balanced',
			},
			{
				displayName: 'Wait Timeout',
				name: 'waitTimeout',
				type: 'number',
				description: 'Maximum time to wait for completion in seconds',
				default: 300,
				typeOptions: {
					minValue: 30,
					maxValue: 1800,
					numberPrecision: 0,
				},
			},
		],
	},
];

const displayOptions = {
	show: {
		operation: ['describe'],
		resource: ['video'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const source = this.getNodeParameter('source', i) as 'url' | 'binary';
	const options = this.getNodeParameter('options', i);

	const webhookUrl = await waitForWebhook(this, i, (options.waitTimeout as number) ?? 300);

	const fields = {
		model: 'Marlin_2B',
		preset: (options.preset as string) || undefined,
		include_metadata: options.includeMetadata === true ? true : undefined,
		return_result_in_response: true,
		webhook_url: webhookUrl,
	};

	if (source === 'url') {
		const videoUrl = this.getNodeParameter('videoUrl', i) as string;
		await apiMultipartRequest.call(this, '/videos/descriptions', { ...fields, video_url: videoUrl });
	} else {
		const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
		const { fileContent, contentType, filename } = await getBinaryDataFile(
			this,
			i,
			binaryPropertyName,
		);
		await apiMultipartRequest.call(this, '/videos/descriptions', {
			...fields,
			video_file: { filename: filename || 'video', contentType, content: fileContent },
		});
	}

	// The webhook() method resumes the execution with the description (events and scenes)
	return [
		{
			...this.getInputData()[i],
			pairedItem: { item: i },
		},
	];
}
