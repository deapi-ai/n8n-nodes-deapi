import type { IDataObject, IExecuteFunctions, INodeExecutionData, JsonObject } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { apiRequest } from '../../transport';
import { toNodeError } from '../../helpers/errors';

export const WEB_AVAILABILITY =
	'Web search is in limited availability; accounts without access get a 404.';

/**
 * Calls a synchronous web endpoint (no job, no webhook). A 404 means web search is not enabled for
 * the account; it is reported as such.
 */
export async function webRequest(
	this: IExecuteFunctions,
	endpoint: '/web/search' | '/web/contents',
	body: IDataObject,
	itemIndex: number,
): Promise<IDataObject> {
	try {
		return (await apiRequest.call(this, 'POST', endpoint, { body })) as IDataObject;
	} catch (error) {
		const httpCode = String(error?.httpCode ?? '');
		if (httpCode === '404') {
			throw new NodeApiError(this.getNode(), { message: error?.message ?? 'Not found' } as JsonObject, {
				httpCode: '404',
				message: WEB_AVAILABILITY,
				description: 'Web search (Web resource) is not enabled for this account.',
				itemIndex,
			});
		}
		throw toNodeError(this.getNode(), error);
	}
}

/**
 * Turns a web response into output items: one item per result (or one item with the whole
 * response). Every item carries `request_id` and `call_cost`, the USD charged for the whole call;
 * a call with no results still returns one item, so its cost is not lost.
 */
export function toWebItems(
	response: IDataObject,
	outputMode: 'perResult' | 'single',
	itemIndex: number,
): INodeExecutionData[] {
	const requestId = response.request_id;
	const callCost = response.cost;
	const results = Array.isArray(response.results) ? (response.results as IDataObject[]) : [];

	if (outputMode === 'single' || results.length === 0) {
		return [
			{
				json: { request_id: requestId, call_cost: callCost, results },
				pairedItem: { item: itemIndex },
			},
		];
	}

	return results.map((result, position) => ({
		json: { ...result, position: position + 1, request_id: requestId, call_cost: callCost },
		pairedItem: { item: itemIndex },
	}));
}

/** `true`, or `{ [key]: value }` when a value is given (the API's "include" object shape). */
export function includeField(
	enabled: boolean | undefined,
	key: 'max_length' | 'query',
	value: string | number | undefined,
): boolean | IDataObject | undefined {
	if (!enabled) return undefined;
	if (value === undefined || value === '' || value === 0) return true;
	return { [key]: value };
}

/** Splits a comma or newline separated list (or takes an array as is). */
export function toList(value: unknown): string[] {
	const items = Array.isArray(value) ? value : String(value ?? '').split(/[\n,]/);
	return items.map((item) => String(item).trim()).filter((item) => item !== '');
}

/** Drops undefined values so that only the fields the user set are sent. */
export function compact(object: IDataObject): IDataObject {
	return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
}
