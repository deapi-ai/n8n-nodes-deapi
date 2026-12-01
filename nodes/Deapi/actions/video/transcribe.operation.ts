import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	updateDisplayOptions,
} from 'n8n-workflow';

import type {
	TranscriptionFileRequest,
	TranscriptionUrlRequest,
} from '../../helpers/interfaces';
import { apiRequest } from '../../transport';
import { getBinaryDataFile } from '../../helpers/binary-data';
import { generateFormdataBody } from '../../helpers/formdata';
import { TRANSCRIPTION_MODEL } from '../../helpers/constants';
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
				description:
					'Transcribe a video from a URL (YouTube, X, Twitch, Kick, TikTok, Instagram supported)',
			},
			{
				name: 'Binary File',
				value: 'binary',
				description: 'Transcribe a video file from binary data',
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
		description:
			'URL of the video to transcribe. YouTube, X, Twitch VODs, Kick, TikTok and Instagram videos are supported.',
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
			'The name of the binary field containing the video file. Supported formats: MP4, MPEG, MOV, AVI, WMV, OGG. Max 50 MB.',
		displayOptions: {
			show: {
				source: ['binary'],
			},
		},
	},
	{
		displayName: 'Include Timestamps',
		name: 'includeTimestamps',
		type: 'boolean',
		required: true,
		default: true,
		description: 'Whether to include timestamps in the transcription output',
	},
	{
		displayName: 'Options',
		name: 'options',
		placeholder: 'Add Option',
		type: 'collection',
		default: {},
		options: [
			{
				displayName: 'Timestamp Level',
				name: 'timestampLevel',
				type: 'options',
				description:
					'Granularity of the timestamps when Include Timestamps is on. Word-level timestamps cost more on some models.',
				options: [
					{
						name: 'Segment',
						value: 'segment',
					},
					{
						name: 'Word',
						value: 'word',
					},
				],
				default: 'segment',
			},
			{
				displayName: 'Wait Timeout',
				name: 'waitTimeout',
				type: 'number',
				description: 'Maximum time to wait for completion in seconds',
				default: 120,
				typeOptions: {
					minValue: 30,
					maxValue: 600, // 10 minutes
					numberPrecision: 0,
				},
			},
		],
	},
];

const displayOptions = {
	show: {
		operation: ['transcribe'],
		resource: ['video'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const source = this.getNodeParameter('source', i) as 'url' | 'binary';
	const includeTimestamps = this.getNodeParameter('includeTimestamps', i) as boolean;
	const options = this.getNodeParameter('options', i);

	const timestampLevel = includeTimestamps
		? ((options.timestampLevel as string | undefined) ?? undefined)
		: undefined;

	const waitTimeout = (options.waitTimeout as number | undefined) ?? 120;
	const webhookUrl = await waitForWebhook(this, i, waitTimeout);

	if (source === 'url') {
		// Video URL - use JSON endpoint
		const videoUrl = this.getNodeParameter('videoUrl', i) as string;

		const body: TranscriptionUrlRequest = {
			source_url: videoUrl,
			model: TRANSCRIPTION_MODEL,
			include_ts: includeTimestamps,
			return_result_in_response: true,
			webhook_url: webhookUrl,
		};
		if (timestampLevel) {
			body.ts_level = timestampLevel;
		}

		await apiRequest.call(this, 'POST', '/audio/transcriptions', { body });
	} else {
		// Binary file - use multipart form-data endpoint
		const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;

		const { fileContent, contentType, filename } = await getBinaryDataFile(
			this,
			i,
			binaryPropertyName,
		);

		const request: TranscriptionFileRequest = {
			source_file: {
				filename: filename || 'video',
				contentType,
				content: fileContent,
			},
			model: TRANSCRIPTION_MODEL,
			include_ts: includeTimestamps,
			ts_level: timestampLevel,
			return_result_in_response: true,
			webhook_url: webhookUrl,
		};

		const boundary = `----n8nFormBoundary${Date.now()}`;
		const body = generateFormdataBody(boundary, request);

		await apiRequest.call(this, 'POST', '/audio/transcriptions', {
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
