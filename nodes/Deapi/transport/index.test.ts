import type { IExecuteFunctions, INode } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { mockDeep } from 'jest-mock-extended';
import { apiRequest } from './index';

const node: INode = {
	id: '1',
	name: 'deAPI',
	type: 'n8n-nodes-deapi.deapi',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

describe('deAPI transport', () => {
	const executeFunctionsMock = mockDeep<IExecuteFunctions>();

	beforeEach(() => {
		jest.clearAllMocks();
		executeFunctionsMock.getNode.mockReturnValue(node);
	});

	it('should call httpRequestWithAuthentication with correct parameters', async () => {
		await apiRequest.call(executeFunctionsMock, 'GET', '/models', {
			qs: {
				per_page: 15,
				page: 1,
			},
		});

		expect(executeFunctionsMock.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith(
			'deApi',
			{
				method: 'GET',
				url: 'https://api.deapi.ai/api/v2/models',
				headers: { Accept: 'application/json' },
				json: true,
				qs: {
					per_page: 15,
					page: 1,
				},
			},
		);
	});

	it('should override the values with `option`', async () => {
		await apiRequest.call(executeFunctionsMock, 'GET', '', {
			option: {
				url: 'https://example.com/override',
				returnFullResponse: true,
			},
		});

		expect(executeFunctionsMock.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith(
			'deApi',
			{
				method: 'GET',
				url: 'https://example.com/override',
				headers: { Accept: 'application/json' },
				json: true,
				returnFullResponse: true,
			},
		);
	});

	it('should pass POST body correctly', async () => {
		await apiRequest.call(executeFunctionsMock, 'POST', '/jobs', {
			body: {
				prompt: 'A beautiful sunset',
				model: 'flux-dev',
			},
		});

		expect(executeFunctionsMock.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith(
			'deApi',
			{
				method: 'POST',
				url: 'https://api.deapi.ai/api/v2/jobs',
				json: true,
				headers: { Accept: 'application/json' },
				body: {
					prompt: 'A beautiful sunset',
					model: 'flux-dev',
				},
			},
		);
	});

	it('should merge custom headers', async () => {
		await apiRequest.call(executeFunctionsMock, 'POST', '/jobs', {
			headers: {
				'Content-Type': 'multipart/form-data',
				'X-Custom': 'value',
			},
		});

		expect(executeFunctionsMock.helpers.httpRequestWithAuthentication).toHaveBeenCalledWith(
			'deApi',
			{
				method: 'POST',
				url: 'https://api.deapi.ai/api/v2/jobs',
				json: true,
				headers: {
					Accept: 'application/json',
					'Content-Type': 'multipart/form-data',
					'X-Custom': 'value',
				},
			},
		);
	});

	it('should explain a 429 rate limit error, with the fix in the description', async () => {
		const rateLimitError = new Error('Too Many Requests') as Error & { httpCode: string };
		rateLimitError.httpCode = '429';
		executeFunctionsMock.helpers.httpRequestWithAuthentication.mockRejectedValue(rateLimitError);

		await expect(apiRequest.call(executeFunctionsMock, 'GET', '/models')).rejects.toMatchObject({
			message: 'deAPI rate limit reached',
			description:
				'Wait and run the workflow again, or upgrade to Premium at https://app.deapi.ai/billing to remove daily caps.',
		});
	});

	it('should re-throw node API errors unchanged', async () => {
		const serverError = new NodeApiError(node, { message: 'Internal Server Error' }, {
			message: 'Internal Server Error',
			httpCode: '500',
		});
		executeFunctionsMock.helpers.httpRequestWithAuthentication.mockRejectedValue(serverError);

		await expect(apiRequest.call(executeFunctionsMock, 'GET', '/models')).rejects.toBe(serverError);
	});

	it('should wrap other errors in a NodeApiError', async () => {
		executeFunctionsMock.helpers.httpRequestWithAuthentication.mockRejectedValue(
			new Error('socket hang up'),
		);

		await expect(apiRequest.call(executeFunctionsMock, 'GET', '/models')).rejects.toBeInstanceOf(
			NodeApiError,
		);
	});
});
