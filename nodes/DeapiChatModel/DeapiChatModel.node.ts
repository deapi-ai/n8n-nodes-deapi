import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	ISupplyDataFunctions,
	SupplyData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { supplyModel } from '@n8n/ai-node-sdk';

/** deAPI chat is served only through the OpenAI-compatible API, not through the native API v2. */
const OAI_BASE_URL = 'https://oai.deapi.ai/v1';

const DEFAULT_MODEL = 'seed-2.0-mini';

type ModelOptions = {
	temperature?: number;
	maxTokens?: number;
	reasoningEffort?: string;
	topP?: number;
	timeout?: number;
};

type CatalogEntry = {
	id?: string;
	context_length?: number;
	pricing?: IDataObject;
};

/**
 * Turns the `GET /v1/models` catalog into dropdown options. The catalog lists media models too;
 * chat models are the ones with `pricing`.
 */
export function toChatModelOptions(catalog: unknown): INodePropertyOptions[] {
	const entries = ((catalog as IDataObject | undefined)?.data ?? []) as CatalogEntry[];
	if (!Array.isArray(entries)) {
		return [];
	}
	return entries
		.filter((entry) => typeof entry?.id === 'string' && entry.pricing)
		.map((entry) => {
			const context = entry.context_length
				? `Context: ${Math.round(entry.context_length / 1000)}k tokens`
				: undefined;
			return {
				name: entry.id as string,
				value: entry.id as string,
				description: context,
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** Builds the extra request fields that ChatOpenAI does not map itself. */
export function buildAdditionalParams(options: ModelOptions): IDataObject | undefined {
	if (options.reasoningEffort && options.reasoningEffort !== 'default') {
		return { reasoning_effort: options.reasoningEffort };
	}
	return undefined;
}

export class DeapiChatModel implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'deAPI Chat Model',
		name: 'deapiChatModel',
		icon: { light: 'file:deapi.svg', dark: 'file:deapi.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{ $parameter["model"] }}',
		description: 'Chat model for AI Agent and LLM Chain nodes, served by deAPI',
		defaults: {
			name: 'deAPI Chat Model',
		},
		codex: {
			categories: ['assistant'],
			subcategories: {
				AI: ['Language Models', 'Root Nodes'],
				'Language Models': ['Chat Models (Recommended)'],
			},
			resources: {
				primaryDocumentation: [
					{
						url: 'https://github.com/deapi-ai/n8n-nodes-deapi?tab=readme-ov-file#chat-model',
					},
				],
			},
		},
		inputs: [],
		outputs: [NodeConnectionTypes.AiLanguageModel],
		outputNames: ['Model'],
		credentials: [
			{
				name: 'deApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Model Name or ID',
				name: 'model',
				type: 'options',
				description:
					'The model which will generate the completion. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
				typeOptions: {
					loadOptionsMethod: 'getModels',
				},
				default: DEFAULT_MODEL,
			},
			{
				displayName: 'Options',
				name: 'options',
				placeholder: 'Add Option',
				description: 'Additional options to add',
				type: 'collection',
				default: {},
				options: [
					{
						displayName: 'Maximum Number of Tokens',
						name: 'maxTokens',
						default: 1024,
						description: 'The maximum number of tokens to generate in the completion',
						type: 'number',
						typeOptions: {
							minValue: 1,
							numberPrecision: 0,
						},
					},
					{
						displayName: 'Reasoning Effort',
						name: 'reasoningEffort',
						default: 'default',
						description:
							'How much the model reasons before answering. None and Minimal turn reasoning off; more effort costs more output tokens. Not every model accepts every value (e.g. glm-5.3: low/high/max).',
						type: 'options',
						options: [
							{
								name: 'Extra High',
								value: 'xhigh',
							},
							{
								name: 'High',
								value: 'high',
							},
							{
								name: 'Low',
								value: 'low',
							},
							{
								name: 'Max',
								value: 'max',
							},
							{
								name: 'Medium',
								value: 'medium',
							},
							{
								name: 'Minimal',
								value: 'minimal',
							},
							{
								name: 'Model Default',
								value: 'default',
							},
							{
								name: 'None',
								value: 'none',
							},
						],
					},
					{
						displayName: 'Sampling Temperature',
						name: 'temperature',
						default: 0.7,
						typeOptions: { maxValue: 2, minValue: 0, numberPrecision: 1 },
						description:
							'Controls randomness: Lowering results in less random completions. As the temperature approaches zero, the model will become deterministic and repetitive.',
						type: 'number',
					},
					{
						displayName: 'Timeout',
						name: 'timeout',
						default: 60000,
						description: 'Maximum amount of time a request is allowed to take in milliseconds',
						type: 'number',
						typeOptions: {
							minValue: 1000,
							numberPrecision: 0,
						},
					},
					{
						displayName: 'Top P',
						name: 'topP',
						default: 1,
						typeOptions: { maxValue: 1, minValue: 0, numberPrecision: 1 },
						description:
							'Controls diversity via nucleus sampling: 0.5 means half of all likelihood-weighted options are considered. We generally recommend altering this or temperature but not both.',
						type: 'number',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const catalog = await this.helpers.httpRequestWithAuthentication.call(this, 'deApi', {
					method: 'GET',
					url: `${OAI_BASE_URL}/models`,
					headers: { Accept: 'application/json' },
					json: true,
				});
				return toChatModelOptions(catalog);
			},
		},
	};

	async supplyData(this: ISupplyDataFunctions, itemIndex: number): Promise<SupplyData> {
		const credentials = await this.getCredentials('deApi');
		const model = this.getNodeParameter('model', itemIndex) as string;
		const options = this.getNodeParameter('options', itemIndex, {}) as ModelOptions;

		return supplyModel(this, {
			type: 'openai',
			baseUrl: OAI_BASE_URL,
			apiKey: credentials.apiKey as string,
			model,
			temperature: options.temperature,
			topP: options.topP,
			maxTokens: options.maxTokens,
			timeout: options.timeout,
			// Never retry a chat request automatically: deAPI bills every attempt
			maxRetries: 0,
			// deAPI reports the exact charge in the final usage chunk of a stream
			streamUsage: true,
			additionalParams: buildAdditionalParams(options),
		});
	}
}
