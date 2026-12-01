import type { IExecuteFunctions, INodeExecutionData, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

/**
 * Video › Replace was removed: deAPI retired the video character replacement model. The operation is
 * no longer offered; the value `replace` stays only so that workflows saved with it stop with a
 * clear message instead of an unknown-operation error.
 */
export const RETIRED_MESSAGE = 'Video replace was retired by deAPI';

export const RETIRED_DESCRIPTION =
	'Use video animation with reference images or videos instead. See https://docs.deapi.ai';

export const description: INodeProperties[] = [];

export async function execute(this: IExecuteFunctions, i: number): Promise<INodeExecutionData[]> {
	throw new NodeOperationError(this.getNode(), RETIRED_MESSAGE, {
		itemIndex: i,
		description: RETIRED_DESCRIPTION,
	});
}
