import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IWebhookFunctions,
} from 'n8n-workflow';

import { toNodeError } from '../helpers/errors';

/** Base URL of the deAPI native API v2. */
export const API_BASE_URL = 'https://api.deapi.ai/api/v2';

type RequestParameters = {
	headers?: IDataObject;
	body?: IDataObject | string;
	qs?: IDataObject;
	option?: IDataObject;
};

export async function apiRequest(
	this: IExecuteFunctions | ILoadOptionsFunctions | IWebhookFunctions,
	method: IHttpRequestMethods,
	endpoint: string,
	parameters?: RequestParameters,
) {
	const { body, qs, option, headers } = parameters ?? {};

	const url = `${API_BASE_URL}${endpoint}`;

	const options = {
		// Without `Accept: application/json` a validation error can come back as an HTML redirect.
		headers: { Accept: 'application/json', ...headers },
		method,
		body,
		qs,
		url,
		json: true,
	};

	if (option && Object.keys(option).length !== 0) {
		Object.assign(options, option);
	}

	try {
		return await this.helpers.httpRequestWithAuthentication.call(this, 'deApi', options);
	} catch (error) {
		const nodeError = toNodeError(this.getNode(), error);
		const httpCode = error?.httpCode ?? ('httpCode' in nodeError ? nodeError.httpCode : undefined);
		if (String(httpCode) === '429') {
			nodeError.message =
				'Rate limit exceeded. Upgrade to Premium at https://app.deapi.ai/billing to remove daily caps.';
		}
		throw nodeError;
	}
}
