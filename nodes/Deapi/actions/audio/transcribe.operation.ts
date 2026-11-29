import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	NodeOperationError,
	updateDisplayOptions,
} from 'n8n-workflow';

import type {
	SyncTranscriptionRequest,
	TranscriptionFileRequest,
} from '../../helpers/interfaces';
import { apiRequest } from '../../transport';
import { getBinaryDataFile } from '../../helpers/binary-data';
import { generateFormdataBody } from '../../helpers/formdata';
import { SYNC_TRANSCRIPTION_MODEL, TRANSCRIPTION_MODEL } from '../../helpers/constants';
import { waitForWebhook } from '../../helpers/wait';
import { unwrapResponse } from '../../helpers/response';
import { toNodeError } from '../../helpers/errors';

const properties: INodeProperties[] = [
	{
		displayName: 'Mode',
		name: 'transcriptionMode',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Asynchronous',
				value: 'async',
				description:
					'Submit a job and wait for the webhook. Any length. Needs an HTTPS n8n instance.',
			},
			{
				name: 'Synchronous (≤ 60s)',
				value: 'sync',
				description:
					'The transcript comes back in the same request. For short clips such as voice notes and commands. Limited availability: accounts without access get a 404 or a 422 on the model.',
			},
		],
		default: 'async',
	},
	{
		displayName: 'Binary Field Name',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		default: 'data',
		placeholder: 'e.g. data',
		description:
			'The name of the binary field containing the audio file. Supported formats: AAC, MP3, MP4/M4A, OGG, WAV, WebM, FLAC.',
	},
	{
		displayName:
			'Synchronous transcription takes clips up to 60 seconds and 16 MB, detects the language itself and returns the text right away. Use Asynchronous for longer audio.',
		name: 'syncNotice',
		type: 'notice',
		default: '',
		displayOptions: {
			show: {
				transcriptionMode: ['sync'],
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
				description: 'Maximum time to wait for completion in seconds (asynchronous mode only)',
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
		resource: ['audio'],
	},
};

export const description = updateDisplayOptions(displayOptions, properties);

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	const mode = this.getNodeParameter('transcriptionMode', i, 'async') as 'async' | 'sync';
	const binaryPropertyName = this.getNodeParameter('binaryPropertyName', i) as string;
	const includeTimestamps = this.getNodeParameter('includeTimestamps', i) as boolean;
	const options = this.getNodeParameter('options', i);

	const timestampLevel = includeTimestamps
		? ((options.timestampLevel as string | undefined) ?? undefined)
		: undefined;

	if (mode === 'sync') {
		return await transcribeSync.call(this, i, binaryPropertyName, includeTimestamps, timestampLevel);
	}

	const waitTimeout = (options.waitTimeout as number | undefined) ?? 120;
	const webhookUrl = await waitForWebhook(this, i, waitTimeout);

	const { fileContent, contentType, filename } = await getBinaryDataFile(
		this,
		i,
		binaryPropertyName,
	);

	const request: TranscriptionFileRequest = {
		source_file: {
			filename: filename || 'audio',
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

	// Return the current input data
	// When the webhook is called, the webhook() method will provide the actual output
	return [
		{
			...this.getInputData()[i],
			pairedItem: { item: i },
		},
	];
}

async function transcribeSync(
	this: IExecuteFunctions,
	i: number,
	binaryPropertyName: string,
	includeTimestamps: boolean,
	timestampLevel: string | undefined,
): Promise<INodeExecutionData[]> {
	const { fileContent, contentType, filename } = await getBinaryDataFile(
		this,
		i,
		binaryPropertyName,
	);

	const request: SyncTranscriptionRequest = {
		model: SYNC_TRANSCRIPTION_MODEL,
		source_file: {
			filename: filename || 'audio',
			contentType,
			content: fileContent,
		},
		include_ts: includeTimestamps,
		ts_level: timestampLevel,
	};

	const boundary = `----n8nFormBoundary${Date.now()}`;
	const body = generateFormdataBody(boundary, request);

	let response: unknown;
	try {
		response = await apiRequest.call(this, 'POST', '/audio/transcriptions/sync', {
			headers: {
				'Content-Type': `multipart/form-data; boundary=${boundary}`,
			},
			option: {
				body,
				json: false,
			},
		});
	} catch (error) {
		if (String(error.httpCode) === '404') {
			throw new NodeOperationError(
				this.getNode(),
				'Synchronous transcription is not available for this account. Use the Asynchronous mode.',
				{
					itemIndex: i,
					description:
						'Synchronous transcription is in limited availability; accounts without access get a 404 or a 422 on `model`.',
				},
			);
		}
		throw toNodeError(this.getNode(), error);
	}

	// { request_id, transcription, duration, language, price, ts_level?, segments? }
	return [
		{
			json: unwrapResponse(response),
			pairedItem: { item: i },
		},
	];
}
