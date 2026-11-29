import type { INode, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

/**
 * Returns the error as an n8n node error: NodeApiError and NodeOperationError pass through unchanged
 * (they keep their HTTP context), anything else is wrapped in a NodeApiError.
 */
export function toNodeError(node: INode, error: unknown): NodeApiError | NodeOperationError {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) {
		return error;
	}
	return new NodeApiError(node, error as JsonObject);
}
