import { IExecuteFunctions, INodeExecutionData, NodeOperationError } from 'n8n-workflow';

import type { DeApiType } from './node.type';
import { assertWebhookSecret } from '../helpers/credentials';
import * as image from './image';
import * as video from './video';
import * as audio from './audio';
import * as prompt from './prompt';
import * as text from './text';
import * as web from './web';

export async function router(this: IExecuteFunctions) {
	const returnData: INodeExecutionData[] = [];

	const items = this.getInputData();
	const resource = this.getNodeParameter('resource', 0);
	const operation = this.getNodeParameter('operation', 0);

	const deApiTypeData = {
		resource,
		operation,
	} as DeApiType;

	let execute;
	switch (deApiTypeData.resource) {
		case 'image':
			execute = image[deApiTypeData.operation].execute;
			break;
		case 'video':
			execute = video[deApiTypeData.operation].execute;
			break;
		case 'audio':
			execute = audio[deApiTypeData.operation].execute;
			break;
		case 'prompt':
			execute = prompt[deApiTypeData.operation].execute;
			break;
		case 'text':
			execute = text[deApiTypeData.operation].execute;
			break;
		case 'web':
			execute = web[deApiTypeData.operation].execute;
			break;
		default:
			throw new NodeOperationError(
				this.getNode(),
				`The operation "${operation}" is not supported!`,
			);
	}

	// Operations that use putExecutionToWait can only process one item per execution,
	// because each execution supports only a single webhook callback to resume.
	const waitingOperations = new Set([
		'image:edit',
		'image:generate',
		'image:ocr',
		'image:removeBackground',
		'image:upscale',
		'video:describe',
		'video:generate',
		'video:generateFromAudio',
		'video:transcribe',
		'video:upscale',
		'audio:cloneVoice',
		'audio:generateMusic',
		'audio:generateSpeech',
		'audio:transcribe',
		'text:embed',
	]);
	// Fast (synchronous) transcription returns the transcript in the same request, so it does not wait
	const isSyncTranscription =
		resource === 'audio' &&
		operation === 'transcribe' &&
		this.getNodeParameter('transcriptionMode', 0, 'async') === 'sync';
	const isWaiting = waitingOperations.has(`${resource}:${operation}`) && !isSyncTranscription;
	const itemCount = isWaiting ? 1 : items.length;

	// Waiting operations verify the deAPI callback with the credential's Webhook Secret
	if (isWaiting) {
		await assertWebhookSecret(this);
	}

	for (let i = 0; i < itemCount; i++) {
		try {
			const responseData = await execute.call(this, i);
			returnData.push(...responseData);
		} catch (error) {
			if (this.continueOnFail()) {
				returnData.push({ json: { error: error.message }, pairedItem: { item: i } });
				continue;
			} else {
				// Adding `itemIndex` allows other workflows to handle this error
				const nodeError = error.context
					? error
					: new NodeOperationError(this.getNode(), error, {
							itemIndex: i,
							description: error.description,
						});
				nodeError.context.itemIndex = i;
				throw nodeError;
			}
		}
	}

	return [returnData];
}
