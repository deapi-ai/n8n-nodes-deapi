import { mockDeep } from 'jest-mock-extended';
import type {
	IBinaryData,
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INode,
	INodeProperties,
	INodePropertyOptions,
} from 'n8n-workflow';
import { NodeApiError, NodeHelpers, NodeOperationError } from 'n8n-workflow';

import { Deapi } from '../Deapi.node';

import * as audio from './audio';
import * as image from './image';
import * as prompt from './prompt';
import * as text from './text';
import * as video from './video';

const node: INode = {
	id: '1',
	name: 'deAPI',
	type: 'n8n-nodes-deapi.deapi',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

/** Builds an execute-functions mock that answers getNodeParameter from `params`. */
function createContext(params: Record<string, unknown>, response: unknown = { data: { request_id: 'r1' } }) {
	const ctx = mockDeep<IExecuteFunctions>();
	(ctx.getNodeParameter as jest.Mock).mockImplementation(
		(name: string, _i: number, fallback?: unknown) => (name in params ? params[name] : fallback),
	);
	ctx.getInputData.mockReturnValue([{ json: { in: 1 } }]);
	ctx.getNode.mockReturnValue(node);
	ctx.evaluateExpression.mockReturnValue('https://n8n.example.com/webhook-waiting/42');
	ctx.helpers.assertBinaryData.mockReturnValue({
		fileName: 'clip.mp3',
		mimeType: 'audio/mpeg',
	} as IBinaryData);
	ctx.helpers.getBinaryDataBuffer.mockResolvedValue(Buffer.from('file-bytes'));
	ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(response);
	return ctx;
}

function lastRequest(ctx: ReturnType<typeof createContext>): IHttpRequestOptions {
	const calls = ctx.helpers.httpRequestWithAuthentication.mock.calls;
	expect(calls.length).toBeGreaterThan(0);
	const [credential, options] = calls[calls.length - 1];
	expect(credential).toBe('deApi');
	return options as IHttpRequestOptions;
}

function multipartText(options: IHttpRequestOptions): string {
	return (options.body as Buffer).toString();
}

function field(body: string, name: string): string | undefined {
	const match = new RegExp(`name="${name.replace(/[[\]]/g, '\\$&')}"\\r\\n\\r\\n([^\\r]*)\\r\\n`).exec(
		body,
	);
	return match?.[1];
}

describe('API v2 requests', () => {
	describe('audio transcription (asynchronous)', () => {
		it('should upload the file to /audio/transcriptions with the current Whisper model', async () => {
			const ctx = createContext({
				binaryPropertyName: 'data',
				includeTimestamps: true,
				options: { timestampLevel: 'word' },
			});

			const result = await audio.transcribe.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.method).toBe('POST');
			expect(options.url).toBe('https://api.deapi.ai/api/v2/audio/transcriptions');
			const body = multipartText(options);
			expect(body).toContain('name="source_file"; filename="clip.mp3"');
			expect(field(body, 'model')).toBe('WhisperLargeV3Ct2');
			expect(field(body, 'include_ts')).toBe('1');
			expect(field(body, 'ts_level')).toBe('word');
			expect(field(body, 'return_result_in_response')).toBe('1');
			expect(field(body, 'webhook_url')).toBe('https://n8n.example.com/webhook-waiting/42/webhook');
			expect(body).not.toContain('WhisperLargeV3\r\n');
			expect(ctx.putExecutionToWait).toHaveBeenCalled();
			expect(result).toEqual([{ json: { in: 1 }, pairedItem: { item: 0 } }]);
		});

		it('should not send ts_level without timestamps', async () => {
			const ctx = createContext({
				binaryPropertyName: 'data',
				includeTimestamps: false,
				options: { timestampLevel: 'word' },
			});

			await audio.transcribe.execute.call(ctx, 0);

			const body = multipartText(lastRequest(ctx));
			expect(field(body, 'include_ts')).toBe('0');
			expect(body).not.toContain('name="ts_level"');
		});
	});

	describe('audio transcription (fast)', () => {
		const syncResponse = {
			data: {
				request_id: 'a1b2',
				transcription: 'Dzień dobry.',
				duration: 9.528,
				language: 'pl',
				price: 0.003812,
				ts_level: 'word',
				segments: [{ start: 0, end: 1.1, text: 'Dzień dobry.', words: [] }],
			},
		};
		const fastParams = {
			transcriptionMode: 'sync',
			binaryPropertyName: 'data',
			includeTimestamps: false,
			options: {},
		};
		const fullResponse = (statusCode: number, body: unknown) => ({ statusCode, body, headers: {} });

		it('should post to /audio/transcriptions/sync and return the transcript without waiting', async () => {
			const ctx = createContext(
				{
					transcriptionMode: 'sync',
					binaryPropertyName: 'data',
					includeTimestamps: true,
					options: { timestampLevel: 'word' },
				},
				fullResponse(200, syncResponse),
			);

			const result = await audio.transcribe.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.method).toBe('POST');
			expect(options.url).toBe('https://api.deapi.ai/api/v2/audio/transcriptions/sync');
			expect((options.headers as IDataObject).Accept).toBe('application/json');
			expect(options.returnFullResponse).toBe(true);
			expect(options.ignoreHttpStatusErrors).toBe(true);
			const body = multipartText(options);
			expect(field(body, 'model')).toBe('FluidSpeechPro');
			expect(body).toContain('name="source_file"; filename="clip.mp3"');
			expect(field(body, 'include_ts')).toBe('1');
			expect(field(body, 'ts_level')).toBe('word');
			expect(body).not.toContain('name="webhook_url"');
			expect(ctx.putExecutionToWait).not.toHaveBeenCalled();
			expect(result).toEqual([{ json: syncResponse.data, pairedItem: { item: 0 } }]);
		});

		it('should not check the file size or duration itself', async () => {
			const ctx = createContext(fastParams, fullResponse(200, syncResponse));
			ctx.helpers.getBinaryDataBuffer.mockResolvedValue(Buffer.alloc(20 * 1024 * 1024));

			await audio.transcribe.execute.call(ctx, 0);

			expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
		});

		it('should parse a string body', async () => {
			const ctx = createContext(
				fastParams,
				fullResponse(
					200,
					JSON.stringify({ data: { transcription: 'Hi', duration: 1.2, language: 'en' } }),
				),
			);

			const result = await audio.transcribe.execute.call(ctx, 0);

			expect(field(multipartText(lastRequest(ctx)), 'include_ts')).toBe('0');
			expect(result[0].json).toEqual({ transcription: 'Hi', duration: 1.2, language: 'en' });
		});

		it('should explain a 404 (no access to fast transcription)', async () => {
			const ctx = createContext(fastParams, fullResponse(404, { message: 'Not Found' }));

			await expect(audio.transcribe.execute.call(ctx, 0)).rejects.toMatchObject({
				message: 'Fast transcription is not available for this request',
				description: expect.stringContaining('Use the Asynchronous mode.'),
			});
		});

		it('should pass the API message for a rejected file through, with the hint', async () => {
			const apiMessage = 'The audio is too long for this endpoint.';
			const ctx = createContext(
				fastParams,
				fullResponse(
					422,
					JSON.stringify({ message: apiMessage, errors: { source_file: [apiMessage] } }),
				),
			);

			const error = await audio.transcribe.execute.call(ctx, 0).catch((e: Error) => e);

			expect(error).toBeInstanceOf(NodeOperationError);
			expect((error as NodeOperationError).message).toBe(apiMessage);
			expect((error as NodeOperationError).description).toBe(
				'Use the Asynchronous mode (regular transcription) for longer audio.',
			);
		});

		it('should explain a 422 on model (no access)', async () => {
			const ctx = createContext(
				fastParams,
				fullResponse(422, { errors: { model: ['This model is not available on your plan.'] } }),
			);

			await expect(audio.transcribe.execute.call(ctx, 0)).rejects.toThrow(
				'This model is not available on your plan.',
			);
		});

		it('should raise other errors as NodeApiError', async () => {
			const ctx = createContext(
				fastParams,
				fullResponse(422, { message: 'Not enough balance.', errors: { balance: ['Not enough balance.'] } }),
			);

			await expect(audio.transcribe.execute.call(ctx, 0)).rejects.toBeInstanceOf(NodeApiError);
		});
	});

	describe('video transcription', () => {
		it('should send a URL as JSON source_url', async () => {
			const ctx = createContext({
				source: 'url',
				videoUrl: 'https://www.youtube.com/watch?v=abc',
				includeTimestamps: true,
				options: {},
			});

			await video.transcribe.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/audio/transcriptions');
			expect(options.body).toEqual({
				source_url: 'https://www.youtube.com/watch?v=abc',
				model: 'WhisperLargeV3Ct2',
				include_ts: true,
				return_result_in_response: true,
				webhook_url: 'https://n8n.example.com/webhook-waiting/42/webhook',
			});
		});

		it('should upload a file as source_file', async () => {
			const ctx = createContext({
				source: 'binary',
				binaryPropertyName: 'data',
				includeTimestamps: false,
				options: {},
			});

			await video.transcribe.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/audio/transcriptions');
			const body = multipartText(options);
			expect(body).toContain('name="source_file"');
			expect(body).not.toContain('name="video"');
			expect(field(body, 'model')).toBe('WhisperLargeV3Ct2');
		});
	});

	describe('prompt boosters', () => {
		it('should boost an image prompt for the selected model', async () => {
			const ctx = createContext(
				{ prompt: 'a red car', targetModel: 'Flux1schnell', options: {} },
				{ prompt: 'A glossy red sports car', negative_prompt: null },
			);

			const result = await prompt.boostImage.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/prompts/enhancements');
			const body = multipartText(options);
			expect(field(body, 'prompt')).toBe('a red car');
			expect(field(body, 'type')).toBe('images.generations');
			expect(field(body, 'model_slug')).toBe('Flux1schnell');
			expect(body).not.toContain('name="negative_prompt"');
			expect(result).toEqual([
				{ json: { prompt: 'A glossy red sports car', negative_prompt: null }, pairedItem: { item: 0 } },
			]);
		});

		it('should boost a video prompt and parse a string response', async () => {
			const ctx = createContext(
				{ prompt: 'a cat runs', options: { negativePrompt: 'blurry' } },
				JSON.stringify({ data: { prompt: 'A tabby cat sprints', negative_prompt: 'blurry, noise' } }),
			);

			const result = await prompt.boostVideo.execute.call(ctx, 0);

			const body = multipartText(lastRequest(ctx));
			expect(field(body, 'type')).toBe('videos.generations');
			expect(field(body, 'model_slug')).toBe('Ltx2_3_22B_Dist_INT8');
			expect(field(body, 'negative_prompt')).toBe('blurry');
			expect((result[0].json as IDataObject).prompt).toBe('A tabby cat sprints');
		});
	});

	describe('new operations', () => {
		it('should extract text from an image at /images/ocr', async () => {
			const ctx = createContext({
				binaryPropertyName: 'data',
				model: 'LightOnOcr_3_4B_Q8',
				options: { format: 'json' },
			});

			await image.ocr.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/images/ocr');
			const body = multipartText(options);
			expect(body).toContain('name="image"; filename="clip.mp3"');
			expect(field(body, 'model')).toBe('LightOnOcr_3_4B_Q8');
			expect(field(body, 'format')).toBe('json');
			expect(body).not.toContain('name="language"');
			expect(field(body, 'return_result_in_response')).toBe('1');
			expect(ctx.putExecutionToWait).toHaveBeenCalled();
		});

		it('should edit an image at /images/edits with 4 steps on FLUX.2 Klein', async () => {
			const ctx = createContext({
				prompt: 'make it blue',
				binaryPropertyName: 'data',
				model: 'Flux_2_Klein_4B_BF16',
				options: { steps: 30, seed: 7 },
			});

			await image.edit.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/images/edits');
			const body = multipartText(options);
			expect(field(body, 'prompt')).toBe('make it blue');
			expect(field(body, 'steps')).toBe('4');
			expect(field(body, 'seed')).toBe('7');
			expect(body).toContain('name="image"');
		});

		it('should use the steps option on Qwen-Image-Edit', async () => {
			const ctx = createContext({
				prompt: 'make it blue',
				binaryPropertyName: 'data',
				model: 'QwenImageEdit_Plus_NF4',
				options: { steps: 30, negativePrompt: 'blur' },
			});

			await image.edit.execute.call(ctx, 0);

			const body = multipartText(lastRequest(ctx));
			expect(field(body, 'steps')).toBe('30');
			expect(field(body, 'negative_prompt')).toBe('blur');
		});

		it('should generate music at /audio/music', async () => {
			const ctx = createContext({
				caption: 'calm piano',
				lyrics: '[Instrumental]',
				duration: 20,
				model: 'AceStep_1_5_XL_Turbo_INT8',
				options: { bpm: 90 },
			});

			await audio.generateMusic.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/audio/music');
			expect(options.body).toEqual({
				caption: 'calm piano',
				lyrics: '[Instrumental]',
				duration: 20,
				model: 'AceStep_1_5_XL_Turbo_INT8',
				inference_steps: 8,
				guidance_scale: 1,
				seed: -1,
				format: 'mp3',
				bpm: 90,
				webhook_url: 'https://n8n.example.com/webhook-waiting/42/webhook',
			});
		});

		it('should describe a video from a URL at /videos/descriptions', async () => {
			const ctx = createContext({
				source: 'url',
				videoUrl: 'https://www.youtube.com/watch?v=abc',
				options: { preset: 'fast' },
			});

			await video.describe.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/videos/descriptions');
			const body = multipartText(options);
			expect(field(body, 'video_url')).toBe('https://www.youtube.com/watch?v=abc');
			expect(field(body, 'model')).toBe('Marlin_2B');
			expect(field(body, 'preset')).toBe('fast');
			expect(body).not.toContain('name="include_metadata"');
			expect(field(body, 'return_result_in_response')).toBe('1');
		});

		it('should describe an uploaded video as video_file', async () => {
			const ctx = createContext({ source: 'binary', binaryPropertyName: 'data', options: {} });

			await video.describe.execute.call(ctx, 0);

			const body = multipartText(lastRequest(ctx));
			expect(body).toContain('name="video_file"; filename="clip.mp3"');
			expect(body).not.toContain('name="video_url"');
		});

		it('should create embeddings at /embeddings', async () => {
			const ctx = createContext({ input: ['one', 'two'], model: 'Bge_M3_FP16', options: {} });

			await text.embed.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/embeddings');
			expect(options.body).toEqual({
				input: ['one', 'two'],
				model: 'Bge_M3_FP16',
				return_result_in_response: true,
				webhook_url: 'https://n8n.example.com/webhook-waiting/42/webhook',
			});
		});

		it('should reject empty embedding input', async () => {
			const ctx = createContext({ input: '', model: 'Bge_M3_FP16', options: {} });

			await expect(text.embed.execute.call(ctx, 0)).rejects.toThrow('Input is empty');
			expect(ctx.helpers.httpRequestWithAuthentication).not.toHaveBeenCalled();
		});
	});

	describe('endpoints', () => {
		it('should generate images at /images/generations', async () => {
			const ctx = createContext({
				prompt: 'a lake',
				model: 'Flux1schnell',
				ratio: 'square',
				options: {},
			});

			await image.generate.execute.call(ctx, 0);

			expect(lastRequest(ctx).url).toBe('https://api.deapi.ai/api/v2/images/generations');
			// A built-in model needs no catalogue call
			expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledTimes(1);
		});

		it('should use the catalogue defaults for a model without built-in settings', async () => {
			const ctx = createContext({
				prompt: 'a lake',
				model: 'NewImageModel',
				ratio: 'square',
				options: {},
			});
			ctx.helpers.httpRequestWithAuthentication
				.mockResolvedValueOnce({
					data: [
						{
							slug: 'NewImageModel',
							info: { defaults: { width: 1024, height: 768, steps: 6 } },
						},
					],
					meta: { current_page: 1, last_page: 1 },
				})
				.mockResolvedValueOnce({ data: { request_id: 'r1' } });

			await image.generate.execute.call(ctx, 0);

			const [catalogueCall, generateCall] = ctx.helpers.httpRequestWithAuthentication.mock.calls;
			expect((catalogueCall[1] as IHttpRequestOptions).qs).toMatchObject({
				'filter[inference_types]': 'txt2img',
			});
			const body = (generateCall[1] as IHttpRequestOptions).body as IDataObject;
			expect(body).toMatchObject({ model: 'NewImageModel', width: 1024, height: 768, steps: 6 });
		});

		it('should use a fixed step count from the catalogue for a new music model', async () => {
			const ctx = createContext({
				caption: 'calm piano',
				lyrics: '[Instrumental]',
				duration: 20,
				model: 'NewMusicModel',
				options: {},
			});
			ctx.helpers.httpRequestWithAuthentication
				.mockResolvedValueOnce({
					data: [
						{
							slug: 'NewMusicModel',
							info: { limits: { min_steps: 32, max_steps: 32, min_guidance: 3, max_guidance: 3 } },
						},
					],
					meta: { last_page: 1 },
				})
				.mockResolvedValueOnce({ data: { request_id: 'r1' } });

			await audio.generateMusic.execute.call(ctx, 0);

			const body = lastRequest(ctx).body as IDataObject;
			expect(body).toMatchObject({ model: 'NewMusicModel', inference_steps: 32, guidance_scale: 3 });
		});

		it('should use the catalogue defaults for a new speech model', async () => {
			const ctx = createContext({ model: 'NewTts', text: 'Hello there', options: {} });
			ctx.helpers.httpRequestWithAuthentication
				.mockResolvedValueOnce({
					data: [
						{
							slug: 'NewTts',
							info: {
								defaults: { lang: 'en', voice: 'Aria', speed: 1, format: 'mp3', sample_rate: 44100 },
							},
						},
					],
					meta: { last_page: 1 },
				})
				.mockResolvedValueOnce({ data: { request_id: 'r1' } });

			await audio.generateSpeech.execute.call(ctx, 0);

			expect(lastRequest(ctx).body).toMatchObject({
				model: 'NewTts',
				mode: 'custom_voice',
				lang: 'en',
				voice: 'Aria',
				format: 'mp3',
				sample_rate: 44100,
			});
		});

		it.each([
			['Ltx2_5_22B_Dist_INT8', undefined, 24],
			['Ltx2_3_22B_Dist_INT8', undefined, 24],
			['Ltxv_13B_0_9_8_Distilled_FP8', 1, 30],
		])('should send no guidance (and steps only where taken) for %s', async (model, steps, fps) => {
			const ctx = createContext({
				source: 'text',
				prompt: 'a lake',
				model,
				ratio: 'square',
				options: {},
			});

			await video.generate.execute.call(ctx, 0);

			const body = lastRequest(ctx).body as IDataObject;
			expect(body.fps).toBe(fps);
			expect(body.steps).toBe(steps);
			expect(body.guidance).toBeUndefined();
		});

		it('should leave steps and guidance out of the image-to-video form for LTX-2.3', async () => {
			const ctx = createContext({
				source: 'image',
				prompt: 'a lake',
				model: 'Ltx2_3_22B_Dist_INT8',
				ratio: 'square',
				firstFrame: 'data',
				options: {},
			});

			await video.generate.execute.call(ctx, 0);

			const body = multipartText(lastRequest(ctx));
			expect(body).toContain('name="first_frame_image"');
			expect(body).not.toContain('name="steps"');
			expect(body).not.toContain('name="guidance"');
		});

		it('should run a retired LTX-2 19B selection on LTX-2.3 22B', async () => {
			const ctx = createContext({
				source: 'text',
				prompt: 'a lake',
				model: 'Ltx2_19B_Dist_FP8',
				ratio: 'square',
				options: {},
			});

			await video.generate.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/videos/generations');
			expect((options.body as IDataObject).model).toBe('Ltx2_3_22B_Dist_INT8');
			// The retired id is never sent, in any request
			for (const [, request] of ctx.helpers.httpRequestWithAuthentication.mock.calls) {
				expect(JSON.stringify(request)).not.toContain('Ltx2_19B');
			}
		});

		it('should not offer the retired LTX-2 19B in the model dropdown', () => {
			const modelProperty = video.generate.description.find((property) => property.name === 'model');
			const staticOptions = (modelProperty?.options ?? []) as Array<{ value: unknown }>;
			const fallbackOptions = ((video.generate as Record<string, unknown>).MODEL_OPTIONS ??
				[]) as Array<{ value: unknown }>;
			const values = [...staticOptions, ...fallbackOptions].map((option) => option.value);

			expect(values).toContain('Ltx2_3_22B_Dist_INT8');
			expect(values).not.toContain('Ltx2_19B_Dist_FP8');
		});
	});
});

const LTX_2_5 = 'Ltx2_5_22B_Dist_INT8';
const LTX_2_3 = 'Ltx2_3_22B_Dist_INT8';

function nodeOf(typeVersion: number, parameters: INode['parameters'] = {}): INode {
	return { ...node, typeVersion, parameters };
}

/** createContext for a node of the given version. */
function contextOf(params: Record<string, unknown>, typeVersion = 1.1) {
	const ctx = createContext(params);
	ctx.getNode.mockReturnValue(nodeOf(typeVersion));
	return ctx;
}

/** The node's parameters as n8n resolves them (defaults filled in) for a node version. */
function resolvedParameters(typeVersion: number, operation: string) {
	const description = new Deapi().description;
	const parameters = { resource: 'video', operation };
	return NodeHelpers.getNodeParameters(
		description.properties,
		parameters,
		true,
		false,
		nodeOf(typeVersion, parameters),
		description,
	) as IDataObject;
}

/** Size presets an operation offers for a model. */
function presetsFor(properties: INodeProperties[], model: string): string[] {
	const options = properties.find((property) => property.name === 'options');
	return ((options?.options ?? []) as INodeProperties[])
		.filter((option) => option.displayOptions?.show?.['/model']?.includes(model))
		.filter((option) => option.displayName === 'Resolution')
		.flatMap((option) => (option.options as INodePropertyOptions[]).map((o) => String(o.value)));
}

describe('LTX video models', () => {
	describe('default model per node version', () => {
		it.each([
			['generate', 1, LTX_2_3],
			['generate', 1.1, LTX_2_5],
			['generateFromAudio', 1, LTX_2_3],
			['generateFromAudio', 1.1, LTX_2_5],
		])('%s, node version %s defaults to %s', (operation, typeVersion, model) => {
			expect(resolvedParameters(typeVersion, operation).model).toBe(model);
		});

		it('new nodes are created at version 1.1', () => {
			const description = new Deapi().description;
			expect(description.version).toEqual([1, 1.1]);
			// Light versioning: without defaultVersion the editor uses the highest listed version
			expect(description.defaultVersion).toBeUndefined();
			expect(Math.max(...(description.version as number[]))).toBe(1.1);
		});

		it('lists LTX-2.5 first and keeps LTX-2.3 in both operations', () => {
			for (const properties of [video.generate.description, video.generateFromAudio.description]) {
				const models = properties.filter((property) => property.name === 'model');
				expect(models).toHaveLength(2);
				for (const model of models) {
					// A dropdown loaded from the catalogue falls back to the built-in list
					const list = (model.options ?? video.generate.MODEL_OPTIONS) as INodePropertyOptions[];
					const values = list.map((option) => option.value);
					expect(values[0]).toBe(LTX_2_5);
					expect(values).toContain(LTX_2_3);
				}
			}
		});
	});

	describe('LTX-2.5 size presets', () => {
		// Limits from the model catalogue card of LTX-2.5 (GET /api/v2/models)
		const minSide = 512;
		const maxSide = 1344;
		const maxPixels = 1_032_192;
		const maxRatio = 2;
		const multiple = 64;

		it.each([
			['generate', video.generate.description],
			['generateFromAudio', video.generateFromAudio.description],
		])('%s offers only sizes the model accepts', (_name, properties) => {
			const presets = presetsFor(properties, LTX_2_5);
			expect(presets.length).toBeGreaterThan(0);
			for (const preset of presets) {
				const [width, height] = preset.split('x').map(Number);
				expect(width % multiple).toBe(0);
				expect(height % multiple).toBe(0);
				for (const side of [width, height]) {
					expect(side).toBeGreaterThanOrEqual(minSide);
					expect(side).toBeLessThanOrEqual(maxSide);
				}
				expect(width * height).toBeLessThanOrEqual(maxPixels);
				expect(Math.max(width, height) / Math.min(width, height)).toBeLessThanOrEqual(maxRatio);
			}
		});
	});

	describe('Video › Generate', () => {
		it.each([
			['square', 768, 768],
			['landscape', 1024, 576],
			['portrait', 576, 1024],
		])('sends LTX-2.5 at 24 fps without steps or guidance (%s %sx%s)', async (ratio, width, height) => {
			const ctx = contextOf({ source: 'text', prompt: 'a lake', model: LTX_2_5, ratio, options: {} });

			await video.generate.execute.call(ctx, 0);

			const body = lastRequest(ctx).body as IDataObject;
			expect(body.model).toBe(LTX_2_5);
			expect(body.fps).toBe(24);
			expect(body.width).toBe(width);
			expect(body.height).toBe(height);
			expect(body.frames).toBe(120);
			expect(body.steps).toBeUndefined();
			expect(body.guidance).toBeUndefined();
		});

		it('uses the chosen LTX-2.5 preset and frame count', async () => {
			const ctx = contextOf({
				source: 'text',
				prompt: 'a lake',
				model: LTX_2_5,
				ratio: 'landscape',
				options: { Ltx25LandscapeSize: '1344x768', Ltx2Frames: 241 },
			});

			await video.generate.execute.call(ctx, 0);

			const body = lastRequest(ctx).body as IDataObject;
			expect([body.width, body.height, body.frames]).toEqual([1344, 768, 241]);
		});

		it('keeps a saved LTX-2.3 selection and its preset unchanged', async () => {
			const ctx = contextOf({
				source: 'text',
				prompt: 'a lake',
				model: LTX_2_3,
				ratio: 'portrait',
				options: { Ltx2PortraitSize: '819x1024' },
			});

			await video.generate.execute.call(ctx, 0);

			const body = lastRequest(ctx).body as IDataObject;
			expect([body.model, body.width, body.height, body.fps]).toEqual([LTX_2_3, 819, 1024, 24]);
		});
	});

	describe('Video › Generate From Audio', () => {
		const base = { prompt: 'a talk', audioBinaryProperty: 'data', ratio: 'square' };

		it('sends the chosen model', async () => {
			const ctx = contextOf({ ...base, model: LTX_2_3, options: {} });

			await video.generateFromAudio.execute.call(ctx, 0);

			const options = lastRequest(ctx);
			expect(options.url).toBe('https://api.deapi.ai/api/v2/videos/audio-syncs');
			expect(field(multipartText(options), 'model')).toBe(LTX_2_3);
		});

		it.each([
			[1, LTX_2_3],
			[1.1, LTX_2_5],
		])('falls back to the default of node version %s (%s)', async (typeVersion, model) => {
			const ctx = contextOf({ ...base, options: {} }, typeVersion);

			await video.generateFromAudio.execute.call(ctx, 0);

			const body = multipartText(lastRequest(ctx));
			expect(field(body, 'model')).toBe(model);
			expect(field(body, 'fps')).toBe('24');
			expect([field(body, 'width'), field(body, 'height')]).toEqual(['768', '768']);
		});

		it('reads the size presets of the chosen model', async () => {
			const options = { ltx25SquareSize: '960x960', squareSize: '1024x1024' };

			const ctx25 = contextOf({ ...base, model: LTX_2_5, options });
			await video.generateFromAudio.execute.call(ctx25, 0);
			const body25 = multipartText(lastRequest(ctx25));
			expect([field(body25, 'width'), field(body25, 'height')]).toEqual(['960', '960']);

			const ctx23 = contextOf({ ...base, model: LTX_2_3, options });
			await video.generateFromAudio.execute.call(ctx23, 0);
			const body23 = multipartText(lastRequest(ctx23));
			expect([field(body23, 'width'), field(body23, 'height')]).toEqual(['1024', '1024']);
		});
	});
});
