import { IDataObject } from 'n8n-workflow';
import type { FormdataFileValue } from './formdata';

export interface TextToImageRequest extends IDataObject {
	prompt: string;
	negative_prompt?: string;
	model: string;
	width: number;
	height: number;
	steps: number;
	seed: number;
	webhook_url: string;
}

export interface TextToVideoRequest extends IDataObject {
	prompt: string;
	model: string;
	frames: number;
	width: number;
	height: number;
	negative_prompt?: string;
	seed: number;
	steps?: number;
	guidance?: number;
	fps: number;
	webhook_url: string;
}

export interface TranscriptionUrlRequest extends IDataObject {
	source_url: string;
	model: string;
	include_ts: boolean;
	ts_level?: string;
	return_result_in_response: boolean;
	webhook_url: string;
}

export interface TextToSpeechRequest extends IDataObject {
	text: string;
	model: string;
	mode: string;
	lang: string;
	voice?: string;
	instruct?: string;
	speed: number;
	format: string;
	sample_rate: number;
	webhook_url: string;
}

/* Form-data content type request interfaces */
export type VoiceCloneRequest = {
	text: string;
	model: string;
	mode: string;
	lang: string;
	speed: number;
	format: string;
	sample_rate: number;
	ref_audio: FormdataFileValue;
	ref_text: string | null;
	webhook_url: string;
};

export type PromptEnhancementRequest = {
	prompt: string;
	type:
		| 'images.generations'
		| 'images.edits'
		| 'videos.generations'
		| 'videos.animations'
		| 'audio.speech'
		| 'audio.music';
	model_slug: string;
	negative_prompt?: string;
	image?: FormdataFileValue;
};

export type ImageToVideoRequest = {
	prompt: string;
	model: string;
	first_frame_image: FormdataFileValue;
	frames: number;
	width: number;
	height: number;
	last_frame_image: FormdataFileValue | null;
	negative_prompt: string | null;
	seed: number;
	steps?: number;
	guidance?: number;
	fps: number;
	webhook_url: string;
};

export type AudioToVideoRequest = {
	prompt: string;
	model: string;
	audio: FormdataFileValue;
	width: number;
	height: number;
	frames: number;
	seed: number;
	fps: number;
	first_frame_image: FormdataFileValue | null;
	last_frame_image: FormdataFileValue | null;
	webhook_url: string;
};

export type TranscriptionFileRequest = {
	source_file: FormdataFileValue;
	model: string;
	include_ts: boolean;
	ts_level?: string;
	return_result_in_response: boolean;
	webhook_url: string;
};

export type SyncTranscriptionRequest = {
	source_file: FormdataFileValue;
	model: string;
	include_ts: boolean;
	ts_level?: string;
};

export type RemoveBackgroundRequest = {
	image: FormdataFileValue;
	model: string;
	webhook_url: string;
};

export type UpscaleRequest = {
	image: FormdataFileValue;
	model: string;
	webhook_url: string;
};

export type VideoReplaceRequest = {
	video: FormdataFileValue;
	ref_image: FormdataFileValue;
	model: string;
	prompt: string | null;
	width: number | null;
	height: number | null;
	steps: number;
	seed: number;
	webhook_url: string;
};

export type VideoUpscaleRequest = {
	video: FormdataFileValue;
	model: string;
	scale: number | null;
	webhook_url: string;
};
