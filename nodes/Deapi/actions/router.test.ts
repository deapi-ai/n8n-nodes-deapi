import { mockDeep } from 'jest-mock-extended';
import type { IExecuteFunctions } from 'n8n-workflow';

import * as image from './image';
import * as video from './video';
import * as audio from './audio';
import * as prompt from './prompt';
import * as text from './text';
import * as web from './web';
import { router } from './router';

describe('Deapi router', () => {
	const mockExecuteFunctions = mockDeep<IExecuteFunctions>();
	const mockImageEdit = jest.spyOn(image.edit, 'execute');
	const mockImageOcr = jest.spyOn(image.ocr, 'execute');
	const mockVideoDescribe = jest.spyOn(video.describe, 'execute');
	const mockAudioGenerateMusic = jest.spyOn(audio.generateMusic, 'execute');
	const mockTextEmbed = jest.spyOn(text.embed, 'execute');
	const mockWebSearch = jest.spyOn(web.search, 'execute');
	const mockWebGetContents = jest.spyOn(web.getContents, 'execute');
	const mockImageGenerate = jest.spyOn(image.generate, 'execute');
	const mockImageRemoveBackground = jest.spyOn(image.removeBackground, 'execute');
	const mockImageUpscale = jest.spyOn(image.upscale, 'execute');
	const mockVideoGenerate = jest.spyOn(video.generate, 'execute');
	const mockVideoGenerateFromAudio = jest.spyOn(video.generateFromAudio, 'execute');
	const mockVideoReplace = jest.spyOn(video.replace, 'execute');
	const mockVideoTranscribe = jest.spyOn(video.transcribe, 'execute');
	const mockVideoUpscale = jest.spyOn(video.upscale, 'execute');
	const mockAudioCloneVoice = jest.spyOn(audio.cloneVoice, 'execute');
	const mockAudioGenerateSpeech = jest.spyOn(audio.generateSpeech, 'execute');
	const mockAudioTranscribe = jest.spyOn(audio.transcribe, 'execute');
	const mockPromptBoostImage = jest.spyOn(prompt.boostImage, 'execute');
	const mockPromptBoostVideo = jest.spyOn(prompt.boostVideo, 'execute');

	const operationMocks = [
		[mockImageEdit, 'image', 'edit'],
		[mockImageOcr, 'image', 'ocr'],
		[mockVideoDescribe, 'video', 'describe'],
		[mockAudioGenerateMusic, 'audio', 'generateMusic'],
		[mockTextEmbed, 'text', 'embed'],
		[mockWebSearch, 'web', 'search'],
		[mockWebGetContents, 'web', 'getContents'],
		[mockImageGenerate, 'image', 'generate'],
		[mockImageRemoveBackground, 'image', 'removeBackground'],
		[mockImageUpscale, 'image', 'upscale'],
		[mockVideoGenerate, 'video', 'generate'],
		[mockVideoGenerateFromAudio, 'video', 'generateFromAudio'],
		[mockVideoReplace, 'video', 'replace'],
		[mockVideoTranscribe, 'video', 'transcribe'],
		[mockVideoUpscale, 'video', 'upscale'],
		[mockAudioCloneVoice, 'audio', 'cloneVoice'],
		[mockAudioGenerateSpeech, 'audio', 'generateSpeech'],
		[mockAudioTranscribe, 'audio', 'transcribe'],
		[mockPromptBoostImage, 'prompt', 'boostImage'],
		[mockPromptBoostVideo, 'prompt', 'boostVideo'],
	];

	beforeEach(() => {
		jest.clearAllMocks();
		mockExecuteFunctions.getCredentials.mockResolvedValue({
			apiKey: 'key',
			webhookSecret: 'secret',
		});
	});

	it.each(operationMocks)('should call the correct method', async (mock, resource, operation) => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? resource : operation,
		);
		mockExecuteFunctions.getInputData.mockReturnValue([
			{
				json: {},
			},
		]);
		(mock as jest.Mock).mockResolvedValue([
			{
				json: {
					foo: 'bar',
				},
			},
		]);

		const result = await router.call(mockExecuteFunctions);

		expect(mock).toHaveBeenCalledWith(0);
		expect(result).toEqual([[{ json: { foo: 'bar' } }]]);
	});

	it('should return an error if the resource is not supported', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'foo' : 'bar',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }]);

		await expect(router.call(mockExecuteFunctions)).rejects.toMatchObject({
			message: 'The resource "foo" is not supported',
			description: expect.stringContaining('Select a resource from the list.'),
		});
	});

	it('should loop over all items for non-waiting operations', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'prompt' : 'boostImage',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([
			{ json: { text: 'item 1' } },
			{ json: { text: 'item 2' } },
			{ json: { text: 'item 3' } },
		]);
		mockPromptBoostImage.mockResolvedValueOnce([{ json: { response: 'foo' } }]);
		mockPromptBoostImage.mockResolvedValueOnce([{ json: { response: 'bar' } }]);
		mockPromptBoostImage.mockResolvedValueOnce([{ json: { response: 'baz' } }]);

		const result = await router.call(mockExecuteFunctions);

		expect(result).toEqual([
			[{ json: { response: 'foo' } }, { json: { response: 'bar' } }, { json: { response: 'baz' } }],
		]);
	});

	it('should stop a waiting operation that receives more than one item, before any request', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'image' : 'generate',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([
			{ json: { text: 'item 1' } },
			{ json: { text: 'item 2' } },
		]);
		// Even with Continue On Fail: dropping items silently is what this check prevents
		mockExecuteFunctions.continueOnFail.mockReturnValue(true);

		await expect(router.call(mockExecuteFunctions)).rejects.toMatchObject({
			message: 'This operation handles one item per run, but it received 2 items',
			description: expect.stringContaining('Loop Over Items node with Batch Size 1'),
		});
		expect(mockImageGenerate).not.toHaveBeenCalled();
		expect(mockExecuteFunctions.putExecutionToWait).not.toHaveBeenCalled();
		mockExecuteFunctions.continueOnFail.mockReturnValue(false);
	});

	it('should run a waiting operation for a single item', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'image' : 'generate',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: { text: 'item 1' } }]);
		mockImageGenerate.mockResolvedValueOnce([{ json: { response: 'foo' } }]);

		const result = await router.call(mockExecuteFunctions);

		expect(mockImageGenerate).toHaveBeenCalledTimes(1);
		expect(result).toEqual([[{ json: { response: 'foo' } }]]);
	});

	it('should process every item for synchronous transcription', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) => {
			if (parameter === 'resource') return 'audio';
			if (parameter === 'transcriptionMode') return 'sync';
			return 'transcribe';
		});
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }, { json: {} }]);
		mockAudioTranscribe.mockResolvedValueOnce([{ json: { transcription: 'one' } }]);
		mockAudioTranscribe.mockResolvedValueOnce([{ json: { transcription: 'two' } }]);

		const result = await router.call(mockExecuteFunctions);

		expect(mockAudioTranscribe).toHaveBeenCalledTimes(2);
		expect(result).toEqual([
			[{ json: { transcription: 'one' } }, { json: { transcription: 'two' } }],
		]);
	});

	it('should stop asynchronous transcription that receives more than one item', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) => {
			if (parameter === 'resource') return 'audio';
			if (parameter === 'transcriptionMode') return 'async';
			return 'transcribe';
		});
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }, { json: {} }, { json: {} }]);

		await expect(router.call(mockExecuteFunctions)).rejects.toThrow(
			'This operation handles one item per run, but it received 3 items',
		);
		expect(mockAudioTranscribe).not.toHaveBeenCalled();
	});

	it('should stop a saved Video › Replace workflow with a clear message', async () => {
		mockVideoReplace.mockRestore();
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'video' : 'replace',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }]);
		mockExecuteFunctions.continueOnFail.mockReturnValue(false);

		await expect(router.call(mockExecuteFunctions)).rejects.toMatchObject({
			message: 'Video replace was retired by deAPI',
			description: 'Use video animation with reference images or videos instead. See https://docs.deapi.ai',
		});
		expect(mockExecuteFunctions.putExecutionToWait).not.toHaveBeenCalled();
		expect(mockExecuteFunctions.helpers.httpRequestWithAuthentication).not.toHaveBeenCalled();
	});

	it('should not offer Video › Replace any more', () => {
		const operation = video.description.find(
			(property) => property.name === 'operation' && property.displayOptions?.show?.resource?.includes('video'),
		);
		const values = ((operation?.options ?? []) as Array<{ value: string }>).map((o) => o.value);

		expect(values).toContain('generate');
		expect(values).not.toContain('replace');
		expect(video.replace.description).toEqual([]);
	});

	it('should fail early in a waiting operation when the Webhook Secret is empty', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'image' : 'generate',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }]);
		mockExecuteFunctions.getCredentials.mockResolvedValue({ apiKey: 'key', webhookSecret: '' });

		await expect(router.call(mockExecuteFunctions)).rejects.toThrow(
			'The deAPI credential has no Webhook Secret.',
		);
		expect(mockImageGenerate).not.toHaveBeenCalled();
	});

	it('should not need the Webhook Secret for operations that answer right away', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'prompt' : 'boostImage',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }]);
		mockExecuteFunctions.getCredentials.mockResolvedValue({ apiKey: 'key' });
		mockPromptBoostImage.mockResolvedValueOnce([{ json: { prompt: 'p' } }]);

		await expect(router.call(mockExecuteFunctions)).resolves.toEqual([[{ json: { prompt: 'p' } }]]);
	});

	it('should process every item for web operations (synchronous)', async () => {
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'web' : 'search',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }, { json: {} }]);
		mockWebSearch.mockResolvedValue([{ json: { url: 'https://a.example' } }]);

		const result = await router.call(mockExecuteFunctions);

		expect(mockWebSearch).toHaveBeenCalledTimes(2);
		expect(result[0]).toHaveLength(2);
	});

	it('should continue on fail', async () => {
		mockExecuteFunctions.continueOnFail.mockReturnValue(true);
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'prompt' : 'boostImage',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }, { json: {} }]);
		mockPromptBoostImage.mockRejectedValue(new Error('Some error'));

		const result = await router.call(mockExecuteFunctions);

		expect(result).toEqual([
			[
				{ json: { error: 'Some error' }, pairedItem: { item: 0 } },
				{ json: { error: 'Some error' }, pairedItem: { item: 1 } },
			],
		]);
	});

	it('should throw an error if continueOnFail is false', async () => {
		mockExecuteFunctions.continueOnFail.mockReturnValue(false);
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'prompt' : 'boostImage',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }]);
		mockPromptBoostImage.mockRejectedValue(new Error('Some error'));

		await expect(router.call(mockExecuteFunctions)).rejects.toThrow('Some error');
	});

	it('should preserve error context when throwing', async () => {
		mockExecuteFunctions.continueOnFail.mockReturnValue(false);
		(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((parameter: string) =>
			parameter === 'resource' ? 'prompt' : 'boostImage',
		);
		mockExecuteFunctions.getInputData.mockReturnValue([{ json: {} }]);
		const errorWithContext = new Error('Some error') as Error & {
			context: Record<string, unknown>;
		};
		errorWithContext.context = { someKey: 'someValue' };
		mockPromptBoostImage.mockRejectedValue(errorWithContext);

		try {
			await router.call(mockExecuteFunctions);
			fail('Expected error to be thrown');
		} catch (error) {
			expect((error as Error & { context: Record<string, unknown> }).context).toEqual({
				someKey: 'someValue',
				itemIndex: 0,
			});
		}
	});
});
