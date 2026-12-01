import type {
	IExecuteFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
	INodeExecutionData,
	IDataObject,
	IWebhookDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import * as image from './actions/image';
import * as video from './actions/video';
import * as audio from './actions/audio';
import * as prompt from './actions/prompt';
import * as text from './actions/text';
import * as web from './actions/web';
import { router } from './actions/router';
import { loadOptions } from './actions/loadOptions';
import { verifyWebhookSignature } from './helpers/webhook-verification';
import { downloadAndPrepareBinaryData } from './helpers/binary-data';
import { TEXT_RESULT_OPERATIONS, fetchTextResult, parseTextResult } from './helpers/job-result';

/**
 * The resume webhook of a waiting execution (like n8n's Wait node): deAPI calls it back with the job
 * result. Nothing is registered on deAPI, so the node has no webhookMethods lifecycle.
 */
const RESUME_WEBHOOKS: IWebhookDescription[] = [
	{
		name: 'default',
		httpMethod: 'POST',
		responseMode: 'onReceived',
		path: 'webhook',
		restartWebhook: true,
	},
];

export class Deapi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'deAPI',
		name: 'deapi',
		icon: { light: 'file:deapi.svg', dark: 'file:deapi.svg' },
		group: ['transform'],
		// 1.1: Video › Generate and Generate From Audio default to LTX-2.5 (version 1 keeps LTX-2.3).
		// Light versioning: new nodes get the highest version, saved workflows keep theirs.
		version: [1, 1.1],
		subtitle: '={{ $parameter["resource"] + ": " + $parameter["operation"] }}',
		description:
			'Generate and edit images, videos, speech and music, transcribe audio and video, read text from images, create embeddings, search the web and boost prompts using deAPI AI models',
		defaults: {
			name: 'deAPI',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'deApi',
				required: true,
			},
		],
		webhooks: RESUME_WEBHOOKS,
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Audio',
						value: 'audio',
					},
					{
						name: 'Image',
						value: 'image',
					},
					{
						name: 'Prompt',
						value: 'prompt',
					},
					{
						name: 'Text',
						value: 'text',
					},
					{
						name: 'Video',
						value: 'video',
					},
					{
						name: 'Web',
						value: 'web',
					},
				],
				default: 'image',
			},
			...image.description,
			...video.description,
			...audio.description,
			...prompt.description,
			...text.description,
			...web.description,
		],
	};

	methods = {
		loadOptions,
	};

	async execute(this: IExecuteFunctions) {
		return await router.call(this);
	}

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		// Get response object for sending HTTP responses
		const res = this.getResponseObject();

		// Get webhook credentials for signature verification
		const credentials = await this.getCredentials('deApi');
		const secret = credentials.webhookSecret as string;

		// Get headers for verification
		const headers = this.getHeaderData();
		const signature = headers['x-deapi-signature'] as string;
		const timestamp = headers['x-deapi-timestamp'] as string;

		// Get request object for raw body and parsed body
		const req = this.getRequestObject();
		const rawBody = req.rawBody;
		const body = req.body;

		// Verify webhook signature
		if (!verifyWebhookSignature(secret, signature, timestamp, rawBody)) {
			res.status(401).send('Invalid signature');
			return {
				noWebhookResponse: true,
			};
		}

		// Signature verified, proceed with webhook processing
		const event = body.event as string;

		// DeAPI sends three types of events:
		// - job.processing: Job started processing (ignore, keep waiting)
		// - job.completed: Job completed successfully (resume execution)
		// - job.failed: Job failed (resume with error data)

		// If this is just a processing notification, acknowledge but don't resume
		if (event === 'job.processing') {
			res.status(200).send('OK');
			return {
				noWebhookResponse: true, // Don't resume execution, keep waiting
			};
		}

		// For completed jobs, download the binary result
		if (event === 'job.completed') {
			const data = body.data as IDataObject;
			const resultUrl = data.result_url as string | undefined;

			// Text results (transcripts, OCR, descriptions, embeddings): put the content into the item
			const operationKey = `${this.getNodeParameter('resource', '')}:${this.getNodeParameter('operation', '')}`;
			if (TEXT_RESULT_OPERATIONS.has(operationKey)) {
				const { raw, binary } = await fetchTextResult(this, data);
				const response: INodeExecutionData = {
					json: { ...data, ...parseTextResult(operationKey, raw) },
					pairedItem: { item: 0 },
				};
				if (binary) {
					response.binary = { data: binary };
				}
				return {
					workflowData: [[response]],
				};
			}

			if (resultUrl) {
				// Download and prepare binary data
				const binaryData = await downloadAndPrepareBinaryData(this, resultUrl);

				const response: INodeExecutionData = {
					json: data,
					binary: {
						data: binaryData,
					},
					pairedItem: { item: 0 },
				};

				return {
					workflowData: [[response]],
				};
			}

			// No result_url (e.g. transcription results) - return JSON directly
			const response: INodeExecutionData = {
				json: body,
				pairedItem: { item: 0 },
			};

			return {
				workflowData: [[response]],
			};
		}

		// For failed jobs, return error data as JSON
		const response: INodeExecutionData = {
			json: body,
			pairedItem: { item: 0 },
		};

		// Resume execution with the webhook data (n8n sends 200 via responseMode: 'onReceived')
		return {
			workflowData: [[response]],
		};
	}
}
