import type { IExecuteFunctions, IHookFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

export const MISSING_WEBHOOK_SECRET_MESSAGE =
	'The deAPI credential has no Webhook Secret. This operation waits for a deAPI webhook and needs the secret to verify it.';

const MISSING_WEBHOOK_SECRET_DESCRIPTION =
	'Copy the secret from https://app.deapi.ai/settings/webhooks into the Webhook Secret field of the deAPI credential. Operations that answer right away (prompt boosters, Fast transcription) and the deAPI Chat Model do not need it.';

/**
 * The Webhook Secret is optional in the credential, because only webhook-based operations use it.
 * Call this before an operation that waits for a deAPI webhook, so a missing secret fails early with
 * a clear message instead of every callback being rejected.
 */
export async function assertWebhookSecret(ctx: IExecuteFunctions | IHookFunctions): Promise<void> {
	const credentials = await ctx.getCredentials('deApi');
	const secret = credentials?.webhookSecret;
	if (typeof secret !== 'string' || secret.trim() === '') {
		throw new NodeOperationError(ctx.getNode(), MISSING_WEBHOOK_SECRET_MESSAGE, {
			description: MISSING_WEBHOOK_SECRET_DESCRIPTION,
		});
	}
}
