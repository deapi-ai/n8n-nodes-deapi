import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
} from 'n8n-workflow';

import { apiRequest } from '../transport';

/** A model as GET /api/v2/models describes it (only the fields the node reads). */
export interface ModelCard {
	slug: string;
	name?: string;
	inference_types?: string[];
	info?: {
		limits?: IDataObject | null;
		defaults?: IDataObject | null;
		features?: IDataObject | null;
	} | null;
}

/** Upper bound on catalogue pages read in one go (the catalogue fits in one page today). */
const MAX_PAGES = 5;

/**
 * Reads the models available to the account for the given inference types, following pagination.
 * The list is account-scoped: it has only the models this key may use.
 */
export async function fetchModels(
	ctx: IExecuteFunctions | ILoadOptionsFunctions,
	inferenceTypes: string[],
): Promise<ModelCard[]> {
	const models: ModelCard[] = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const response = (await apiRequest.call(ctx, 'GET', '/models', {
			qs: {
				limit: 100,
				page,
				'filter[inference_types]': inferenceTypes.join(','),
			},
		})) as IDataObject;
		const data = response?.data;
		if (!Array.isArray(data)) {
			break;
		}
		for (const entry of data as ModelCard[]) {
			if (entry && typeof entry.slug === 'string') {
				models.push(entry);
			}
		}
		const meta = (response.meta ?? {}) as IDataObject;
		const lastPage = Number(meta.last_page ?? 1);
		if (!Number.isFinite(lastPage) || page >= lastPage) {
			break;
		}
	}
	return models;
}

/** Turns model cards into dropdown options, sorted by name. */
export function toModelOptions(models: ModelCard[]): INodePropertyOptions[] {
	const seen = new Set<string>();
	return models
		.filter((model) => !seen.has(model.slug) && seen.add(model.slug))
		.map((model) => {
			const option: INodePropertyOptions = { name: model.name || model.slug, value: model.slug };
			if (option.name !== model.slug) {
				option.description = model.slug;
			}
			return option;
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Loads a model dropdown from the catalogue. When the call fails (no credential yet, network error,
 * unexpected body) or returns nothing, the built-in list is shown instead, so the node stays usable.
 */
export async function loadModelOptions(
	ctx: ILoadOptionsFunctions,
	inferenceTypes: string[],
	fallback: INodePropertyOptions[],
): Promise<INodePropertyOptions[]> {
	try {
		const options = toModelOptions(await fetchModels(ctx, inferenceTypes));
		return options.length ? options : fallback;
	} catch {
		return fallback;
	}
}

/**
 * Finds one model card, for models the node has no built-in settings for (it then uses the card's
 * defaults). Returns undefined when the catalogue cannot be read or does not list the model.
 */
export async function findModelCard(
	ctx: IExecuteFunctions,
	inferenceTypes: string[],
	slug: string,
): Promise<ModelCard | undefined> {
	try {
		return (await fetchModels(ctx, inferenceTypes)).find((model) => model.slug === slug);
	} catch {
		return undefined;
	}
}

/** Reads a number from a card's `info.defaults` or `info.limits`. */
export function cardNumber(
	card: ModelCard | undefined,
	section: 'defaults' | 'limits',
	key: string,
): number | undefined {
	const value = card?.info?.[section]?.[key];
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/**
 * Reads a feature flag from a card's `info.features`. Undefined when the card does not say, which
 * is not the same as false: only an explicit false means the model refuses that parameter.
 */
export function cardFeature(card: ModelCard | undefined, key: string): boolean | undefined {
	const value = card?.info?.features?.[key];
	return typeof value === 'boolean' ? value : undefined;
}

/** Reads a string from a card's `info.defaults`. */
export function cardString(card: ModelCard | undefined, key: string): string | undefined {
	const value = card?.info?.defaults?.[key];
	return typeof value === 'string' && value !== '' ? value : undefined;
}
