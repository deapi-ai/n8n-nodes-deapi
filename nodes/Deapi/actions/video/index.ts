import type { INodeProperties } from 'n8n-workflow';

import * as describe from './describe.operation';
import * as generate from './generate.operation';
import * as generateFromAudio from './generateFromAudio.operation';
import * as replace from './replace.operation';
import * as transcribe from './transcribe.operation';
import * as upscale from './upscale.operation';

export { describe, generate, generateFromAudio, replace, transcribe, upscale };

export const description: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Describe',
				value: 'describe',
				action: 'Describe a video',
				description: 'Lists what happens on screen, with timestamps (reads the picture, not the audio)',
			},
			{
				name: 'Generate a Video',
				value: 'generate',
				action: 'Generate a video',
				description: 'Generates a video from text prompt or image(s)',
			},
			{
				name: 'Generate From Audio',
				value: 'generateFromAudio',
				action: 'Generate from audio',
				description: 'Generates a video conditioned on an audio file and text prompt',
			},
			{
				name: 'Replace Person in Video',
				value: 'replace',
				action: 'Replace person in video',
				description: 'Replaces a person in a video with a character from a reference image',
			},
			{
				name: 'Transcribe a Video',
				value: 'transcribe',
				action: 'Transcribe a video',
				description: 'Transcribes audio from a video to text',
			},
			{
				name: 'Upscale a Video',
				value: 'upscale',
				action: 'Upscale a video',
				description: 'Upscales a video using AI super-resolution models',
			},
		],
		default: 'generate',
		displayOptions: {
			show: {
				resource: ['video'],
			},
		},
	},
	...describe.description,
	...generate.description,
	...generateFromAudio.description,
	...replace.description,
	...transcribe.description,
	...upscale.description,
];
