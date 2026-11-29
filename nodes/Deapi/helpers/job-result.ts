import type { IBinaryData, IDataObject, IWebhookFunctions } from 'n8n-workflow';

import { apiRequest } from '../transport';

/**
 * Operations whose result is text or JSON rather than media. On `job.completed` the node reads the
 * result file and puts its content into the output item, next to the file itself.
 */
export const TEXT_RESULT_OPERATIONS = new Set([
	'audio:transcribe',
	'video:transcribe',
	'video:describe',
	'image:ocr',
	'text:embed',
]);

export interface TextResult {
	/** The raw result: a JSON document or plain text. Undefined when no result could be read. */
	raw?: string;
	/** The result file, when it could be downloaded. */
	binary?: IBinaryData;
}

/**
 * Reads the result of a finished text job. Downloads `result_url` (a pre-signed storage URL, no
 * credentials sent) and keeps it as binary data too. Falls back to `GET /jobs/{id}`, whose `result`
 * is filled because text jobs are submitted with `return_result_in_response: true`.
 */
export async function fetchTextResult(
	ctx: IWebhookFunctions,
	data: IDataObject,
): Promise<TextResult> {
	const resultUrl = data.result_url as string | undefined;
	if (resultUrl) {
		try {
			const response = await ctx.helpers.httpRequest({
				method: 'GET',
				url: resultUrl,
				encoding: 'arraybuffer',
				returnFullResponse: true,
			});
			const buffer = Buffer.from(response.body as Buffer);
			const urlPath = new URL(resultUrl).pathname;
			const filename = urlPath.split('/').pop() || 'result';
			const mimeType = response.headers?.['content-type'] as string | undefined;
			const binary = await ctx.helpers.prepareBinaryData(buffer, filename, mimeType);
			return { raw: buffer.toString('utf8'), binary };
		} catch {
			// The URL may have expired; read the job instead.
		}
	}

	const jobId = data.job_request_id as string | undefined;
	if (!jobId) {
		return {};
	}
	const job = (await apiRequest.call(ctx, 'GET', `/jobs/${encodeURIComponent(jobId)}`)) as IDataObject;
	const jobData = (job?.data ?? {}) as IDataObject;
	const result = jobData.result;
	if (typeof result === 'string') {
		return { raw: result };
	}
	if (result != null) {
		return { raw: JSON.stringify(result) };
	}
	return {};
}

function tryParseJson(raw: string): unknown {
	const trimmed = raw.trim();
	if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
		return undefined;
	}
	try {
		return JSON.parse(trimmed);
	} catch {
		return undefined;
	}
}

/**
 * Turns a text result into output fields for the given `resource:operation`.
 *
 * - transcription: `transcription` (plain text), plus `language`, `ts_level` and `segments` when the
 *   model returns a JSON document (WhisperLargeV3Ct2 always does)
 * - OCR: `text`
 * - video description and embeddings: `result` (the parsed JSON document)
 *
 * Unknown shapes are kept as `result`, so nothing is lost.
 */
export function parseTextResult(operationKey: string, raw: string | undefined): IDataObject {
	if (raw === undefined) {
		return {};
	}
	const parsed = tryParseJson(raw);
	const doc =
		parsed && typeof parsed === 'object' && !Array.isArray(parsed)
			? (parsed as IDataObject)
			: undefined;

	switch (operationKey) {
		case 'audio:transcribe':
		case 'video:transcribe': {
			if (doc && typeof doc.text === 'string') {
				const fields: IDataObject = { transcription: doc.text };
				for (const key of ['language', 'ts_level', 'segments']) {
					if (doc[key] !== undefined && doc[key] !== null) {
						fields[key] = doc[key];
					}
				}
				return fields;
			}
			return { transcription: raw };
		}
		case 'image:ocr': {
			if (doc && typeof doc.text === 'string') {
				return { text: doc.text, result: doc };
			}
			return parsed === undefined ? { text: raw } : { text: raw, result: parsed as IDataObject };
		}
		default:
			return { result: (parsed ?? raw) as IDataObject };
	}
}
