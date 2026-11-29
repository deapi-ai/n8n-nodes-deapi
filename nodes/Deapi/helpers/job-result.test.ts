/* eslint-disable @n8n/community-nodes/no-restricted-imports */
import type { IBinaryData, IWebhookFunctions } from 'n8n-workflow';
import { mockDeep } from 'jest-mock-extended';

import { fetchTextResult, parseTextResult, TEXT_RESULT_OPERATIONS } from './job-result';

describe('job-result', () => {
	describe('TEXT_RESULT_OPERATIONS', () => {
		it('should list the transcription operations', () => {
			expect(TEXT_RESULT_OPERATIONS.has('audio:transcribe')).toBe(true);
			expect(TEXT_RESULT_OPERATIONS.has('video:transcribe')).toBe(true);
			expect(TEXT_RESULT_OPERATIONS.has('image:generate')).toBe(false);
		});
	});

	describe('parseTextResult', () => {
		it('should read a JSON transcript', () => {
			const raw = JSON.stringify({
				text: 'Hello world.',
				language: 'en',
				ts_level: 'segment',
				diarization_available: true,
				segments: [{ start: 0, end: 1.2, text: 'Hello world.' }],
			});

			expect(parseTextResult('audio:transcribe', raw)).toEqual({
				transcription: 'Hello world.',
				language: 'en',
				ts_level: 'segment',
				segments: [{ start: 0, end: 1.2, text: 'Hello world.' }],
			});
		});

		it('should keep a plain-text transcript as is', () => {
			expect(parseTextResult('video:transcribe', '[0:00 - 0:02] Hello')).toEqual({
				transcription: '[0:00 - 0:02] Hello',
			});
		});

		it('should return OCR text', () => {
			expect(parseTextResult('image:ocr', 'Invoice no. 7')).toEqual({ text: 'Invoice no. 7' });
		});

		it('should parse other JSON results into `result`', () => {
			const raw = JSON.stringify({ events: [{ start: 0, end: 3, description: 'A cat' }] });

			expect(parseTextResult('video:describe', raw)).toEqual({
				result: { events: [{ start: 0, end: 3, description: 'A cat' }] },
			});
		});

		it('should return nothing when there is no result', () => {
			expect(parseTextResult('audio:transcribe', undefined)).toEqual({});
		});
	});

	describe('fetchTextResult', () => {
		const binary = { data: 'x', mimeType: 'application/json', fileName: 'r.json' } as IBinaryData;

		it('should download result_url without credentials and keep the file', async () => {
			const ctx = mockDeep<IWebhookFunctions>();
			ctx.helpers.httpRequest.mockResolvedValue({
				body: Buffer.from('{"text":"Hi"}'),
				headers: { 'content-type': 'application/json' },
			});
			ctx.helpers.prepareBinaryData.mockResolvedValue(binary);

			const result = await fetchTextResult(ctx, {
				job_request_id: 'job-1',
				result_url: 'https://storage.example.com/results/r.json?sig=1',
			});

			expect(ctx.helpers.httpRequest).toHaveBeenCalledWith({
				method: 'GET',
				url: 'https://storage.example.com/results/r.json?sig=1',
				encoding: 'arraybuffer',
				returnFullResponse: true,
			});
			expect(ctx.helpers.httpRequestWithAuthentication).not.toHaveBeenCalled();
			expect(result).toEqual({ raw: '{"text":"Hi"}', binary });
		});

		it('should fall back to GET /jobs/{id} when the download fails', async () => {
			const ctx = mockDeep<IWebhookFunctions>();
			ctx.helpers.httpRequest.mockRejectedValue(new Error('expired'));
			ctx.helpers.httpRequestWithAuthentication.mockResolvedValue({
				data: { status: 'done', result: '{"text":"Hi"}' },
			});

			const result = await fetchTextResult(ctx, {
				job_request_id: 'job-1',
				result_url: 'https://storage.example.com/results/r.json',
			});

			expect(ctx.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith(
				'deApi',
				expect.objectContaining({
					method: 'GET',
					url: 'https://api.deapi.ai/api/v2/jobs/job-1',
				}),
			);
			expect(result).toEqual({ raw: '{"text":"Hi"}' });
		});
	});
});
