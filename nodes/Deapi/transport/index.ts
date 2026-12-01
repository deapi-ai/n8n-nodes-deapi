import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IWebhookFunctions,
} from 'n8n-workflow';

import { toNodeError } from '../helpers/errors';
import { generateFormdataBody } from '../helpers/formdata';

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
			nodeError.message = 'deAPI rate limit reached';
			nodeError.description =
				'Wait and run the workflow again, or upgrade to Premium at https://app.deapi.ai/billing to remove daily caps.';
		}
		throw nodeError;
	}
}

/**
 * Sends a multipart/form-data request built from `fields` (see generateFormdataBody: booleans as
 * 1 / 0, undefined fields left out, file objects as file parts).
 */
export async function apiMultipartRequest(
	this: IExecuteFunctions,
	endpoint: string,
	fields: Parameters<typeof generateFormdataBody>[1],
) {
	const boundary = `----n8nFormBoundary${Date.now()}`;
	const body = generateFormdataBody(boundary, fields);

	return await apiRequest.call(this, 'POST', endpoint, {
		headers: {
			'Content-Type': `multipart/form-data; boundary=${boundary}`,
		},
		option: {
			body,
			json: false,
		},
	});
}
