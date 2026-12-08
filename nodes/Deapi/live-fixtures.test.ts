/**
 * Tests against real API responses saved in test/fixtures (no credentials in them):
 * - api-v2-models.json: GET /api/v2/models, all pages (2026-11-29; the since-retired gpt-image-1.5 removed)
 * - web-search-response.json, web-contents-response.json: POST /api/v2/web/search and /web/contents
 */
import { mockDeep } from 'jest-mock-extended';
import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INode,
	INodeProperties,
	INodePropertyOptions,
} from 'n8n-workflow';

import catalogue from '../../test/fixtures/api-v2-models.json';
import webSearchResponse from '../../test/fixtures/web-search-response.json';
import webContentsResponse from '../../test/fixtures/web-contents-response.json';
import { loadOptions } from './actions/loadOptions';
import * as audio from './actions/audio';
import * as image from './actions/image';
import * as video from './actions/video';
import * as web from './actions/web';
import { toWebItems } from './actions/web/common';
import { MODEL_OPTIONS as imageGenerationModels } from './actions/image/generate.operation';
import { MODEL_OPTIONS as imageEditModels } from './actions/image/edit.operation';
import { MODEL_OPTIONS as ocrModels } from './actions/image/ocr.operation';
import { MODEL_OPTIONS as videoGenerationModels } from './actions/video/generate.operation';
import { MODEL_OPTIONS as speechModels } from './actions/audio/generateSpeech.operation';
import { MODEL_OPTIONS as musicModels } from './actions/audio/generateMusic.operation';
import { MODEL_OPTIONS as embeddingModels } from './actions/text/embed.operation';
import { SYNC_TRANSCRIPTION_MODEL, TRANSCRIPTION_MODEL } from './helpers/constants';

type Card = { slug: string; inference_types: string[] };
const cards = catalogue.data as unknown as Card[];

const node: INode = {
	id: '1',
	name: 'deAPI',
	type: 'n8n-nodes-deapi.deapi',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

/** Answers GET /models like the API: filtered by `filter[inference_types]`; anything else gets `other`. */
function catalogueServer(other: unknown = { data: { request_id: 'r1' } }) {
	return async (_credential: string, options: IHttpRequestOptions) => {
		if (options.method === 'GET' && String(options.url).endsWith('/api/v2/models')) {
			const types = String((options.qs as IDataObject)['filter[inference_types]'] ?? '').split(',');
			const data = catalogue.data.filter((card) =>
				card.inference_types.some((type: string) => types.includes(type)),
			);
			return { data, meta: { current_page: 1, last_page: 1 } };
		}
		return other;
	};
}

function slugsFor(...types: string[]): string[] {
	return cards
		.filter((card) => card.inference_types.some((type) => types.includes(type)))
		.map((card) => card.slug)
		.sort();
}

describe('built-in model lists against the live catalogue', () => {
	it.each([
		['image generation', imageGenerationModels, 'txt2img'],
		['image edit', imageEditModels, 'img2img'],
		['OCR', ocrModels, 'img2txt'],
		['video generation', videoGenerationModels, 'txt2video'],
		['speech', speechModels, 'txt2audio'],
		['music', musicModels, 'txt2music'],
		['embeddings', embeddingModels, 'txt2embedding'],
	] as const)('every built-in %s model is in the catalogue', (_name, builtIn, type) => {
		const available = slugsFor(type);
		for (const option of builtIn) {
			expect(available).toContain(option.value);
		}
	});

	it.each([
		['Ben2', 'img-rmbg'],
		['RealESRGAN_x4', 'img-upscale'],
		['RealESRGAN_Vid_x2', 'vid-upscale'],
		['RealESRGAN_Vid_x4', 'vid-upscale'],
		['FlashVSR_Tiny', 'vid-upscale'],
		['Ltx2_5_22B_Dist_INT8', 'audio2video'],
		['Ltx2_3_22B_Dist_INT8', 'audio2video'],
		['Qwen3_TTS_12Hz_1_7B_Base', 'txt2audio'],
		['Marlin_2B', 'video2desc'],
		[TRANSCRIPTION_MODEL, 'audio_file2text'],
		[TRANSCRIPTION_MODEL, 'video2text'],
	])('the fixed model %s is in the catalogue for %s', (slug, type) => {
		expect(slugsFor(type)).toContain(slug);
	});

	it.each([
		['Video › Generate', video.generate.description],
		['Video › Generate From Audio', video.generateFromAudio.description],
	])('%s offers only LTX-2.5 sizes its catalogue card accepts', (_name, properties) => {
		const limits = (catalogue.data as unknown as IDataObject[]).find(
			(card) => card.slug === 'Ltx2_5_22B_Dist_INT8',
		)?.info as { limits: Record<string, number> };
		const { min_side, max_side, max_pixels, max_ratio, dimension_multiple } = limits.limits;
		const collection = properties.find((property) => property.name === 'options');
		const presets = ((collection?.options ?? []) as INodeProperties[])
			.filter((option) => option.displayName === 'Resolution')
			.filter((option) => option.displayOptions?.show?.['/model']?.includes('Ltx2_5_22B_Dist_INT8'))
			.flatMap((option) => (option.options as INodePropertyOptions[]).map((o) => String(o.value)));

		expect(presets.length).toBeGreaterThan(0);
		for (const preset of presets) {
			const [width, height] = preset.split('x').map(Number);
			for (const side of [width, height]) {
				expect(side % dimension_multiple).toBe(0);
				expect(side).toBeGreaterThanOrEqual(min_side);
				expect(side).toBeLessThanOrEqual(max_side);
			}
			expect(width * height).toBeLessThanOrEqual(max_pixels);
			expect(Math.max(width, height) / Math.min(width, height)).toBeLessThanOrEqual(max_ratio);
		}
	});

	it('does not list the Fast transcription model (it is a static id)', () => {
		expect(cards.map((card) => card.slug)).not.toContain(SYNC_TRANSCRIPTION_MODEL);
	});
});

describe('model dropdowns from the live catalogue', () => {
	function loadContext(source?: string) {
		const ctx = mockDeep<ILoadOptionsFunctions>();
		ctx.getNode.mockReturnValue(node);
		ctx.getCurrentNodeParameter.mockReturnValue(source);
		ctx.helpers.httpRequestWithAuthentication.mockImplementation(catalogueServer() as never);
		return ctx;
	}

	it.each([
		['getImageGenerationModels', ['txt2img']],
		['getImageEditModels', ['img2img']],
		['getOcrModels', ['img2txt']],
		['getMusicModels', ['txt2music']],
		['getEmbeddingModels', ['txt2embedding']],
	] as const)('%s lists every %s model, with its name', async (method, types) => {
		const options = await loadOptions[method].call(loadContext());

		expect(options.map((option) => option.value).sort()).toEqual(slugsFor(...types));
		for (const option of options) {
			expect(option.name).not.toBe('');
		}
	});

	it('lists text-to-video or image-to-video models depending on the source', async () => {
		const textModels = await loadOptions.getVideoGenerationModels.call(loadContext('text'));
		const imageModels = await loadOptions.getVideoGenerationModels.call(loadContext('image'));

		expect(textModels.map((option) => option.value).sort()).toEqual(slugsFor('txt2video'));
		expect(imageModels.map((option) => option.value).sort()).toEqual(slugsFor('img2video'));
	});

	it('lists the speech models without the voice-cloning one', async () => {
		const options = await loadOptions.getSpeechModels.call(loadContext());
		const values = options.map((option) => option.value);

		expect(values).toEqual(expect.arrayContaining(speechModels.map((option) => option.value)));
		expect(values).not.toContain('Qwen3_TTS_12Hz_1_7B_Base');
	});
});

describe('defaults for models without built-in settings, from real cards', () => {
	function executeContext(params: Record<string, unknown>) {
		const ctx = mockDeep<IExecuteFunctions>();
		(ctx.getNodeParameter as jest.Mock).mockImplementation(
			(name: string, _i: number, fallback?: unknown) => (name in params ? params[name] : fallback),
		);
		ctx.getNode.mockReturnValue(node);
		ctx.getInputData.mockReturnValue([{ json: {} }]);
		ctx.evaluateExpression.mockReturnValue('https://n8n.example.com/webhook-waiting/1');
		ctx.helpers.assertBinaryData.mockReturnValue({ fileName: 'in.png', mimeType: 'image/png' } as never);
		ctx.helpers.getBinaryDataBuffer.mockResolvedValue(Buffer.from('img'));
		ctx.helpers.httpRequestWithAuthentication.mockImplementation(catalogueServer() as never);
		return ctx;
	}

	function submitted(ctx: ReturnType<typeof executeContext>): IHttpRequestOptions {
		const calls = ctx.helpers.httpRequestWithAuthentication.mock.calls;
		return calls[calls.length - 1][1] as IHttpRequestOptions;
	}

	function formField(options: IHttpRequestOptions, name: string): string | undefined {
		const body = (options.body as Buffer).toString();
		return new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)\\r\\n`).exec(body)?.[1];
	}

	it('image: steps and size from the card (Z-Anime Distill)', async () => {
		const ctx = executeContext({
			prompt: 'a fox',
			model: 'ZAnimeDistill_8Step_INT8',
			ratio: 'square',
			options: {},
		});

		await image.generate.execute.call(ctx, 0);

		expect(submitted(ctx).body).toMatchObject({ width: 768, height: 768, steps: 8 });
	});

	it('image: no steps and the default quality tier for a model with quality tiers (GPT Image 2.6)', async () => {
		const ctx = executeContext({ prompt: 'a fox', model: 'gpt-image-2.6', ratio: 'square', options: {} });

		await image.generate.execute.call(ctx, 0);

		const body = submitted(ctx).body as IDataObject;
		expect(body).toMatchObject({ width: 1024, height: 768, quality: 'medium' });
		expect(body.steps).toBeUndefined();
	});

	it('video: size, frames and fps from the card, no steps or guidance where refused (Kling 4.0)', async () => {
		const ctx = executeContext({
			source: 'text',
			prompt: 'a fox',
			model: 'kling-4',
			ratio: 'landscape',
			options: {},
		});

		await video.generate.execute.call(ctx, 0);

		const body = submitted(ctx).body as IDataObject;
		expect(body).toMatchObject({ width: 1280, height: 720, frames: 121, fps: 24 });
		expect(body.steps).toBeUndefined();
		expect(body.guidance).toBeUndefined();
	});

	it('video: the fixed step count from the card (Veo 3.1)', async () => {
		const ctx = executeContext({
			source: 'text',
			prompt: 'a fox',
			model: 'veo-3.1',
			ratio: 'landscape',
			options: {},
		});

		await video.generate.execute.call(ctx, 0);

		const body = submitted(ctx).body as IDataObject;
		expect(body).toMatchObject({ width: 1280, height: 720, frames: 97, fps: 24, steps: 1 });
		expect(body.guidance).toBeUndefined();
	});

	it('image edit: no steps for a model that takes none (Nano Banana 2.1)', async () => {
		const ctx = executeContext({
			prompt: 'make it blue',
			binaryPropertyName: 'data',
			model: 'nano-banana-2.1',
			options: {},
		});

		await image.edit.execute.call(ctx, 0);

		const request = submitted(ctx);
		expect(formField(request, 'model')).toBe('nano-banana-2.1');
		expect(formField(request, 'steps')).toBeUndefined();
	});

	it.each([
		['MiniMaxMusic3_11B_INT8', 30, 1.7],
		['AceStep_1_5_XL_Turbo_INT8', 8, 1],
		['AceStep_1_5_XL_Base_INT8', 5, 3],
	])('music: steps and guidance for %s', async (model, steps, guidance) => {
		const ctx = executeContext({ caption: 'calm piano', lyrics: '[Instrumental]', duration: 30, model, options: {} });

		await audio.generateMusic.execute.call(ctx, 0);

		expect(submitted(ctx).body).toMatchObject({ model, inference_steps: steps, guidance_scale: guidance });
	});

	it('music: the Inference Steps and Guidance Scale options override the card', async () => {
		const ctx = executeContext({
			caption: 'calm piano',
			lyrics: '[Instrumental]',
			duration: 30,
			model: 'AceStep_1_5_XL_Base_INT8',
			options: { inferenceSteps: 40, guidanceScale: 7 },
		});

		await audio.generateMusic.execute.call(ctx, 0);

		expect(submitted(ctx).body).toMatchObject({ inference_steps: 40, guidance_scale: 7 });
	});
});

describe('real web responses', () => {
	it('turns a search response into one item per result', () => {
		const items = toWebItems(webSearchResponse as IDataObject, 'perResult', 0);

		expect(items).toHaveLength(webSearchResponse.results.length);
		items.forEach((item, index) => {
			const result = webSearchResponse.results[index] as IDataObject;
			expect(item.json).toEqual({
				...result,
				position: index + 1,
				request_id: webSearchResponse.request_id,
				call_cost: webSearchResponse.cost,
			});
			expect(item.json.url).toEqual(expect.stringMatching(/^https:\/\//));
			expect(item.pairedItem).toEqual({ item: 0 });
		});
	});

	it('turns a contents response into items and keeps the unknown page with its reason', () => {
		const items = toWebItems(webContentsResponse as IDataObject, 'perResult', 2);

		expect(items.map((item) => item.json.status)).toEqual(['ok', 'unknown']);
		expect(items[0].json.text).toEqual(expect.any(String));
		expect(items[1].json).toEqual({
			url: 'https://unreachable.invalid/page',
			status: 'unknown',
			reason: 'fetch_failed',
			position: 2,
			request_id: webContentsResponse.request_id,
			call_cost: webContentsResponse.cost,
		});
		expect(items[1].pairedItem).toEqual({ item: 2 });
	});

	it('returns the real responses through the operations', async () => {
		const ctx = mockDeep<IExecuteFunctions>();
		(ctx.getNodeParameter as jest.Mock).mockImplementation(
			(name: string, _i: number, fallback?: unknown) =>
				({ query: 'transcription', urls: 'https://deapi.ai, https://unreachable.invalid/page', options: {} })[
					name
				] ?? fallback,
		);
		ctx.getNode.mockReturnValue(node);
		ctx.helpers.httpRequestWithAuthentication
			.mockResolvedValueOnce(webSearchResponse)
			.mockResolvedValueOnce(webContentsResponse);

		const searchItems = await web.search.execute.call(ctx, 0);
		const contentItems = await web.getContents.execute.call(ctx, 0);

		expect(searchItems).toHaveLength(3);
		expect(contentItems.map((item) => item.json.status)).toEqual(['ok', 'unknown']);
	});
});
