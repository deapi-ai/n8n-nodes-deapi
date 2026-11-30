import type { ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';

import { loadModelOptions } from '../helpers/models';
import { MODEL_OPTIONS as imageGenerationModels } from './image/generate.operation';
import { MODEL_OPTIONS as imageEditModels } from './image/edit.operation';
import { MODEL_OPTIONS as ocrModels } from './image/ocr.operation';
import { MODEL_OPTIONS as videoGenerationModels } from './video/generate.operation';
import { MODEL_OPTIONS as speechModels } from './audio/generateSpeech.operation';
import { MODEL_OPTIONS as musicModels } from './audio/generateMusic.operation';
import { MODEL_OPTIONS as embeddingModels } from './text/embed.operation';

/** Text-to-speech models that only clone a voice (they need reference audio); used by Clone a Voice. */
const VOICE_CLONE_ONLY_MODELS = new Set(['Qwen3_TTS_12Hz_1_7B_Base']);

/**
 * Model dropdowns, loaded from GET /api/v2/models for the inference type of each operation.
 * Each falls back to the operation's built-in list when the catalogue cannot be read.
 */
export const loadOptions = {
	async getImageGenerationModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		return await loadModelOptions(this, ['txt2img'], imageGenerationModels);
	},

	async getImageEditModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		return await loadModelOptions(this, ['img2img'], imageEditModels);
	},

	async getOcrModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		return await loadModelOptions(this, ['img2txt'], ocrModels);
	},

	async getVideoGenerationModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		const source = this.getCurrentNodeParameter('source') as string | undefined;
		const inferenceType = source === 'image' ? 'img2video' : 'txt2video';
		return await loadModelOptions(this, [inferenceType], videoGenerationModels);
	},

	async getSpeechModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		const options = await loadModelOptions(this, ['txt2audio'], speechModels);
		return options.filter((option) => !VOICE_CLONE_ONLY_MODELS.has(String(option.value)));
	},

	async getMusicModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		return await loadModelOptions(this, ['txt2music'], musicModels);
	},

	async getEmbeddingModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		return await loadModelOptions(this, ['txt2embedding'], embeddingModels);
	},
};
