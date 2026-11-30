import type { IDataObject } from 'n8n-workflow';

/**
 * Normalizes a deAPI response body. Multipart requests are sent with `json: false`, so the body
 * can arrive as a JSON string; most v2 responses wrap the payload in `data`.
 */
export function unwrapResponse(response: unknown): IDataObject {
	let parsed: unknown = response;
	if (typeof response === 'string') {
		try {
			parsed = JSON.parse(response);
		} catch {
			return { result: response };
		}
	}
	if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
		const object = parsed as IDataObject;
		const data = object.data;
		if (data && typeof data === 'object' && !Array.isArray(data)) {
			return data as IDataObject;
		}
		return object;
	}
	return { result: parsed as IDataObject[string] };
}
