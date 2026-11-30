/** Default model for asynchronous (job-based) transcription. */
export const TRANSCRIPTION_MODEL = 'WhisperLargeV3Ct2';

/**
 * Model for fast (synchronous) transcription of short audio clips. GET /models does not list it,
 * so it is a static id; the API states the current limits in its validation errors.
 */
export const SYNC_TRANSCRIPTION_MODEL = 'FluidSpeechPro';

