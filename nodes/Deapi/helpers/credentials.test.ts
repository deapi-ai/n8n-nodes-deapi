import { mockDeep } from 'jest-mock-extended';
import type { IHookFunctions, INode } from 'n8n-workflow';

import { assertWebhookSecret, MISSING_WEBHOOK_SECRET_MESSAGE } from './credentials';

const node: INode = {
	id: '1',
	name: 'deAPI Trigger',
	type: 'n8n-nodes-deapi.deapiTrigger',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

describe('assertWebhookSecret', () => {
	it.each([[{}], [{ webhookSecret: '' }], [{ webhookSecret: '   ' }]])(
		'should throw a clear error for %j',
		async (credentials) => {
			const ctx = mockDeep<IHookFunctions>();
			ctx.getNode.mockReturnValue(node);
			ctx.getCredentials.mockResolvedValue({ apiKey: 'key', ...credentials });

			await expect(assertWebhookSecret(ctx)).rejects.toThrow(MISSING_WEBHOOK_SECRET_MESSAGE);
		},
	);

	it('should pass when the secret is set', async () => {
		const ctx = mockDeep<IHookFunctions>();
		ctx.getCredentials.mockResolvedValue({ apiKey: 'key', webhookSecret: 's3cret' });

		await expect(assertWebhookSecret(ctx)).resolves.toBeUndefined();
	});
});
