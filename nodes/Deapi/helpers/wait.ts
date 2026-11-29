import type { IExecuteFunctions } from 'n8n-workflow';

/**
 * Puts the execution to wait for the deAPI webhook and returns the URL deAPI must call back.
 * The wait is registered first, so the callback cannot arrive before n8n listens for it.
 *
 * @param timeoutSeconds - how long to wait before the execution resumes without a result
 */
export async function waitForWebhook(
	ctx: IExecuteFunctions,
	itemIndex: number,
	timeoutSeconds: number,
): Promise<string> {
	await ctx.putExecutionToWait(new Date(Date.now() + timeoutSeconds * 1000));

	const resumeUrl = ctx.evaluateExpression('{{ $execution.resumeUrl }}', itemIndex) as string;
	return `${resumeUrl}/webhook`;
}
