import type { INodeProperties } from 'n8n-workflow';

import * as edit from './edit.operation';
import * as generate from './generate.operation';
import * as ocr from './ocr.operation';
import * as removeBackground from './removeBackground.operation';
import * as upscale from './upscale.operation';

export { edit, generate, ocr, removeBackground, upscale };

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Edit',
				value: 'edit',
				action: 'Edit an image',
				description: 'Changes an image as described by a text prompt',
			},
			{
				name: 'Extract Text (OCR)',
				value: 'ocr',
				action: 'Extract text from an image',
				description: 'Reads the text in an image',
			},
			{
				name: 'Generate an Image',
				value: 'generate',
				action: 'Generate an image',
				description: 'Generates an image from a text prompt',
			},
			{
				name: 'Remove Background',
				value: 'removeBackground',
				action: 'Remove background',
				description: 'Remove the background from an image',
			},
			{
				name: 'Upscale an Image',
				value: 'upscale',
				action: 'Upscale an image',
				description: 'Increase an image resolution x4',
			},
		],
		default: 'generate',
		displayOptions: {
			show: {
				resource: ['image'],
			},
		},
	},
	...edit.description,
	...generate.description,
	...ocr.description,
	...removeBackground.description,
	...upscale.description,
];
