import {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	JsonObject,
	NodeApiError,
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
					'Regular transcription: submits a job and waits for the webhook. For audio of any length. Needs an HTTPS n8n instance.',
			},
			{
				name: 'Fast (Short Audio Clips)',
				value: 'sync',
				description:
					'Fast transcription for short audio clips; use Asynchronous for longer audio. Current limits: docs.deapi.ai.',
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
			'Fast transcription returns the text in the same request and detects the language itself. It is for short audio clips (current limits: docs.deapi.ai); use Asynchronous for longer audio. Fast transcription is in limited availability; accounts without access get a 404 or a 422 on the model.',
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
				description: 'Maximum time to wait for completion in seconds (Asynchronous mode only)',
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

/** The hint added to every refusal of fast transcription: longer audio goes to the regular mode. */
const USE_ASYNC_HINT = 'Use the Asynchronous mode (regular transcription) for longer audio.';

function parseBody(body: unknown): IDataObject {
	if (typeof body === 'string') {
		try {
			return JSON.parse(body) as IDataObject;
		} catch {
			return { message: body };
		}
	}
	return (body ?? {}) as IDataObject;
}

/** First message of a Laravel-style `errors.<field>` entry. */
function fieldError(body: IDataObject, field: string): string | undefined {
	const errors = body.errors as IDataObject | undefined;
	const entry = errors?.[field];
	if (Array.isArray(entry)) return entry.length ? String(entry[0]) : undefined;
	return typeof entry === 'string' ? entry : undefined;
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

	// Read the status ourselves, so that the API's own validation message reaches the user.
	// The limits are the API's to state; this node does not hardcode them.
	const response = (await apiRequest.call(this, 'POST', '/audio/transcriptions/sync', {
		headers: {
			'Content-Type': `multipart/form-data; boundary=${boundary}`,
		},
		option: {
			body,
			json: false,
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
		},
	})) as { statusCode?: number; body?: unknown };

	const statusCode = response.statusCode ?? 200;
	const responseBody = parseBody(response.body);

	if (statusCode === 404) {
		throw new NodeOperationError(
			this.getNode(),
			'Fast transcription is not available for this account. Use the Asynchronous mode.',
			{
				itemIndex: i,
				description:
					'Fast transcription is in limited availability; accounts without access get a 404 or a 422 on `model`.',
			},
		);
	}

	if (statusCode === 422) {
		// Too long, too big, unreadable or unsupported file: pass the API's message through
		const sourceFileError = fieldError(responseBody, 'source_file');
		if (sourceFileError) {
			throw new NodeOperationError(this.getNode(), sourceFileError, {
				itemIndex: i,
				description: USE_ASYNC_HINT,
			});
		}
		const modelError = fieldError(responseBody, 'model');
		if (modelError) {
			throw new NodeOperationError(this.getNode(), modelError, {
				itemIndex: i,
				description:
					'Fast transcription is in limited availability; accounts without access get a 404 or a 422 on `model`. Use the Asynchronous mode.',
			});
		}
	}

	if (statusCode >= 400) {
		throw new NodeApiError(this.getNode(), responseBody as JsonObject, {
			httpCode: String(statusCode),
			message: (responseBody.message as string | undefined) ?? undefined,
			itemIndex: i,
		});
	}

	// { request_id, transcription, duration, language, price, ts_level?, segments? }
	return [
		{
			json: unwrapResponse(responseBody),
			pairedItem: { item: i },
		},
	];
}
