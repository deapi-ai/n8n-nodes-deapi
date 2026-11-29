import { mockDeep } from 'jest-mock-extended';
import type { IExecuteFunctions, IHttpRequestOptions, ILoadOptionsFunctions, INode } from 'n8n-workflow';

import { cardNumber, fetchModels, findModelCard, loadModelOptions, toModelOptions } from './models';
import { loadOptions } from '../actions/loadOptions';
import { MODEL_OPTIONS as speechFallback } from '../actions/audio/generateSpeech.operation';

const node: INode = {
	id: '1',
	name: 'deAPI',
	type: 'n8n-nodes-deapi.deapi',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

const page = (data: unknown[], currentPage = 1, lastPage = 1) => ({
	data,
	meta: { current_page: currentPage, last_page: lastPage, per_page: 100, total: data.length },
});

function loadContext() {
	const ctx = mockDeep<ILoadOptionsFunctions>();
	ctx.getNode.mockReturnValue(node);
	return ctx;
}

describe('model catalogue', () => {
	it('should filter by inference type and follow pagination', async () => {
		const ctx = loadContext();
		ctx.helpers.httpRequestWithAuthentication
			.mockResolvedValueOnce(page([{ slug: 'A', name: 'Model A' }], 1, 2))
			.mockResolvedValueOnce(page([{ slug: 'B', name: 'Model B' }], 2, 2));

		const models = await fetchModels(ctx, ['txt2img']);

		expect(models.map((m) => m.slug)).toEqual(['A', 'B']);
		const calls = ctx.helpers.httpRequestWithAuthentication.mock.calls;
		expect(calls).toHaveLength(2);
		const first = calls[0][1] as IHttpRequestOptions;
		expect(first.method).toBe('GET');
		expect(first.url).toBe('https://api.deapi.ai/api/v2/models');
		expect(first.qs).toEqual({ limit: 100, page: 1, 'filter[inference_types]': 'txt2img' });
		expect((calls[1][1] as IHttpRequestOptions).qs).toMatchObject({ page: 2 });
	});

	it('should turn cards into sorted, de-duplicated options', () => {
		expect(
			toModelOptions([
				{ slug: 'Zeta', name: 'Zeta Model' },
				{ slug: 'Alpha' },
				{ slug: 'Zeta', name: 'Zeta Model' },
			]),
		).toEqual([
			{ name: 'Alpha', value: 'Alpha' },
			{ name: 'Zeta Model', value: 'Zeta', description: 'Zeta' },
		]);
	});

	it('should fall back to the built-in list when the catalogue cannot be read', async () => {
		const ctx = loadContext();
		ctx.helpers.httpRequestWithAuthentication.mockRejectedValue(new Error('offline'));
		const fallback = [{ name: 'Fallback Model', value: 'fallback' }];

		await expect(loadModelOptions(ctx, ['txt2img'], fallback)).resolves.toBe(fallback);
	});

	it('should fall back to the built-in list when the catalogue is empty', async () => {
		const ctx = loadContext();
		ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(page([]));
		const fallback = [{ name: 'Fallback Model', value: 'fallback' }];

		await expect(loadModelOptions(ctx, ['txt2img'], fallback)).resolves.toBe(fallback);
	});

	it('should find a model card and read its numbers', async () => {
		const ctx = mockDeep<IExecuteFunctions>();
		ctx.getNode.mockReturnValue(node);
		ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(
			page([{ slug: 'New', info: { defaults: { width: 1024, steps: 6 }, limits: { min_steps: 2 } } }]),
		);

		const card = await findModelCard(ctx, ['txt2img'], 'New');

		expect(cardNumber(card, 'defaults', 'width')).toBe(1024);
		expect(cardNumber(card, 'limits', 'min_steps')).toBe(2);
		expect(cardNumber(card, 'defaults', 'height')).toBeUndefined();
		await expect(findModelCard(ctx, ['txt2img'], 'Missing')).resolves.toBeUndefined();
	});
});

describe('model dropdowns', () => {
	it('should load image-to-video models when the source is an image', async () => {
		const ctx = loadContext();
		ctx.getCurrentNodeParameter.mockReturnValue('image');
		ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(page([{ slug: 'Vid', name: 'Vid' }]));

		const options = await loadOptions.getVideoGenerationModels.call(ctx);

		expect(options.map((o) => o.value)).toEqual(['Vid']);
		const request = ctx.helpers.httpRequestWithAuthentication.mock.calls[0][1] as IHttpRequestOptions;
		expect(request.qs).toMatchObject({ 'filter[inference_types]': 'img2video' });
	});

	it('should leave voice-cloning-only models out of the speech list', async () => {
		const ctx = loadContext();
		ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(
			page([
				{ slug: 'Kokoro', name: 'Kokoro' },
				{ slug: 'Qwen3_TTS_12Hz_1_7B_Base', name: 'Qwen3 TTS Base' },
			]),
		);

		const options = await loadOptions.getSpeechModels.call(ctx);

		expect(options.map((o) => o.value)).toEqual(['Kokoro']);
	});

	it('should show the built-in speech list when the catalogue fails', async () => {
		const ctx = loadContext();
		ctx.helpers.httpRequestWithAuthentication.mockRejectedValue(new Error('401'));

		await expect(loadOptions.getSpeechModels.call(ctx)).resolves.toEqual(speechFallback);
	});

	it.each([
		['getImageGenerationModels', 'txt2img'],
		['getImageEditModels', 'img2img'],
		['getOcrModels', 'img2txt'],
		['getMusicModels', 'txt2music'],
		['getEmbeddingModels', 'txt2embedding'],
	] as const)('%s should ask for %s', async (method, inferenceType) => {
		const ctx = loadContext();
		ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(page([{ slug: 'M', name: 'M' }]));

		await loadOptions[method].call(ctx);

		const request = ctx.helpers.httpRequestWithAuthentication.mock.calls[0][1] as IHttpRequestOptions;
		expect(request.qs).toMatchObject({ 'filter[inference_types]': inferenceType });
	});
});
