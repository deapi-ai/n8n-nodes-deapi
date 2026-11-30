import { AllEntities } from 'n8n-workflow';

type NodeMap = {
	image: 'edit' | 'generate' | 'ocr' | 'removeBackground' | 'upscale';
	video: 'describe' | 'generate' | 'generateFromAudio' | 'replace' | 'transcribe' | 'upscale';
	audio: 'cloneVoice' | 'generateMusic' | 'generateSpeech' | 'transcribe';
	prompt: 'boostImage' | 'boostVideo';
	text: 'embed';
	web: 'getContents' | 'search';
};

export type DeApiType = AllEntities<NodeMap>;
