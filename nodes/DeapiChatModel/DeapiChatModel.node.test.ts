import { mockDeep } from 'jest-mock-extended';
import type { ILoadOptionsFunctions, ISupplyDataFunctions } from 'n8n-workflow';

jest.mock('@n8n/ai-node-sdk', () => ({
	supplyModel: jest.fn((_ctx: unknown, config: unknown) => ({ response: config })),
}));

import { supplyModel } from '@n8n/ai-node-sdk';
import { buildAdditionalParams, DeapiChatModel, toChatModelOptions } from './DeapiChatModel.node';

const catalog = {
	data: [
		{ id: 'Flux1schnell', object: 'model' },
		{
			id: 'seed-2.0-mini',
			context_length: 262144,
			pricing: { prompt: '0.0000001', completion: '0.0000004' },
		},
		{
			id: 'glm-5.3',
			context_length: 1000000,
			pricing: { prompt: '0.000001', completion: '0.000003' },
		},
		{ id: 'WhisperLargeV3Ct2' },
	],
};

describe('deAPI Chat Model', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	describe('toChatModelOptions', () => {
		it('should keep only chat models (entries with pricing), sorted', () => {
			expect(toChatModelOptions(catalog)).toEqual([
				{ name: 'glm-5.3', value: 'glm-5.3', description: 'Context: 1000k tokens' },
				{ name: 'seed-2.0-mini', value: 'seed-2.0-mini', description: 'Context: 262k tokens' },
			]);
		});

		it('should return an empty list for an unexpected body', () => {
			expect(toChatModelOptions(undefined)).toEqual([]);
			expect(toChatModelOptions({ data: 'nope' })).toEqual([]);
		});
	});

	describe('buildAdditionalParams', () => {
		it.each(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])(
			'should pass reasoning_effort %s through',
			(effort) => {
				expect(buildAdditionalParams({ reasoningEffort: effort })).toEqual({
					reasoning_effort: effort,
				});
			},
		);

		it('should offer all seven reasoning efforts plus the model default', () => {
			const options = new DeapiChatModel().description.properties.find((p) => p.name === 'options')
				?.options as Array<{ name: string; options?: Array<{ value: string }> }>;
			const effort = options.find((o) => o.name === 'reasoningEffort');
			expect(effort?.options?.map((o) => o.value).sort()).toEqual(
				['default', 'high', 'low', 'max', 'medium', 'minimal', 'none', 'xhigh'].sort(),
			);
			expect(options.find((o) => o.name === 'maxRetries')).toBeUndefined();
		});

		it('should send nothing for the model default', () => {
			expect(buildAdditionalParams({ reasoningEffort: 'default' })).toBeUndefined();
			expect(buildAdditionalParams({})).toBeUndefined();
		});
	});

	describe('getModels', () => {
		it('should read the OpenAI-compatible catalog with the deAPI credential', async () => {
			const ctx = mockDeep<ILoadOptionsFunctions>();
			ctx.helpers.httpRequestWithAuthentication.mockResolvedValue(catalog);

			const options = await new DeapiChatModel().methods.loadOptions.getModels.call(ctx);

			expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith('deApi', {
				method: 'GET',
				url: 'https://oai.deapi.ai/v1/models',
				headers: { Accept: 'application/json' },
				json: true,
			});
			expect(options.map((o) => o.value)).toEqual(['glm-5.3', 'seed-2.0-mini']);
		});
	});

	describe('supplyData', () => {
		it('should supply an OpenAI-compatible model pointed at deAPI', async () => {
			const ctx = mockDeep<ISupplyDataFunctions>();
			ctx.getCredentials.mockResolvedValue({ apiKey: 'test-key', webhookSecret: 'x' });
			(ctx.getNodeParameter as jest.Mock).mockImplementation((name: string) =>
				name === 'model'
					? 'qwen3.8-flash'
					: { temperature: 0.2, maxTokens: 256, reasoningEffort: 'none' },
			);

			await new DeapiChatModel().supplyData.call(ctx, 0);

			expect(supplyModel).toHaveBeenCalledWith(ctx, {
				type: 'openai',
				baseUrl: 'https://oai.deapi.ai/v1',
				apiKey: 'test-key',
				model: 'qwen3.8-flash',
				temperature: 0.2,
				topP: undefined,
				maxTokens: 256,
				timeout: undefined,
				maxRetries: 0,
				streamUsage: true,
				additionalParams: { reasoning_effort: 'none' },
			});
		});
	});
});
