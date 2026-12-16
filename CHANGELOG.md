# Changelog

## [0.5.2] - 2026-12-16

### Changed
- The Reasoning Effort description says that only `none` turns reasoning off, and on which models it does not; the README notes the `tool_choice` and stop limits of some chat models.
- deAPI Chat Model: "Model Name or ID" is marked as required, and so is "Download Binary Result" on the deAPI Trigger (both always had a value; this only follows the n8n community node lint rule).

## [0.5.1] - 2026-12-01

### Changed
- **Operations that wait for a deAPI webhook take one input item per run.** Before, they processed only the first item and dropped the others silently; now they stop with an error before sending anything. To process several items, put a Loop Over Items node with Batch Size 1 in front of the deAPI node. Operations that answer right away (Web, the prompt boosters, Fast transcription) still process every item.
- Labels follow the n8n UX guidelines: "Binary Field Name" fields are now "Input Data Field Name" (the parameter names are unchanged, so saved workflows are not affected), and the actions read "Generate speech", "Transcribe audio", "Remove image background", "Boost image prompt", "Boost video prompt" and "Generate video from audio".
- Error messages say what happened and the error description says how to fix it (rate limit, unsupported resource, resolution format, Fast transcription not available, Web › Get Contents without content, the retired Video › Replace).
- deAPI Trigger: a notice explains where to add the webhook URL in deAPI; "Trigger On" has no tooltip.
- New example workflow `examples/deAPI_web_chat.json` (web search with the deAPI Chat Model, Get Contents, Fast transcription). The README describes what the older `deAPI_guide.json` covers and no longer quotes fixed Fast transcription limits (they are on docs.deapi.ai). Tested with n8n 2.50.3.
- Lint runs in CI and before publishing, in the n8n strict mode.
- Fast transcription is now available to all accounts; the limited-availability note was removed from the node and the README. A 404, or a 422 on `model`, still stops with a pointer to the Asynchronous mode.

### Fixed
- The codex files are now part of the package (the build did not copy them, so n8n never read them) and follow the n8n node verification rules: the deAPI Chat Model codex is only in its codex file, with the `Development` category and without `subcategories`; the deAPI codex `nodeVersion` is `1.1`, matching the node version; every codex `node` field has the `<package>.<node>` form (`n8n-nodes-deapi.deapi`, `n8n-nodes-deapi.deapiTrigger`, `n8n-nodes-deapi.deapiChatModel`). The deAPI Chat Model is still offered on the Chat Model input of the AI Agent and the LLM chains.
- The deAPI node no longer sets a redundant `defaultVersion`; new nodes still get node version 1.1.

## [0.5.0] - 2026-11-30

### Added
- Audio › Transcribe: **Mode** parameter with a new **Fast (Short Audio Clips)** option: fast transcription for short audio (`POST /api/v2/audio/transcriptions/sync`, currently up to 60 s, see [docs.deapi.ai](https://docs.deapi.ai)). The transcript comes back in the same request, without a webhook, so all input items are processed. When the API rejects a clip (for example too long), its message is shown with a hint to use the Asynchronous mode. Fast transcription is in limited availability; accounts without access get a 404 or a 422 on `model`. The default stays Asynchronous.
- Image › Edit (`/images/edits`): FLUX.2 Klein 4B and Qwen-Image-Edit Plus.
- Image › Extract Text (OCR) (`/images/ocr`): LightOnOCR-3 4B; the text is returned as `text`.
- Audio › Generate Music (`/audio/music`): ACE-Step 1.5 XL Turbo, MP3 (other music models use the steps and guidance from their catalogue card, or the Inference Steps / Guidance Scale options).
- Video › Describe (`/videos/descriptions`): timestamped events and scenes of a video from a URL or a file (Marlin 2B), returned as `result`.
- Text › Create Embeddings (`/embeddings`): BGE M3, one text or an array; returned as `result`.
- **deAPI Chat Model** sub-node for AI Agent and LLM Chain nodes, using the deAPI OpenAI-compatible API (`https://oai.deapi.ai/v1`). The model list is loaded from `GET /v1/models` (chat models only); options: maximum tokens, reasoning effort (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`), temperature, top P, timeout. Chat requests are never retried automatically (each attempt is billed). Built on n8n's AI node SDK (`@n8n/ai-node-sdk`, a peer dependency provided by n8n), so it needs n8n 2.16 or newer.
- **Web** resource: **Search** (`/web/search`) and **Get Contents** (`/web/contents`). Synchronous; one item per result by default, each with `request_id` and `call_cost`. Pages that could not be read keep their `status` (and `reason` for `unknown`). Web search is in limited availability; accounts without access get a 404.
- Model dropdowns for image generation and editing, OCR, video generation, speech, music and embeddings are loaded from `GET /api/v2/models` (filtered by inference type), with the built-in lists as a fallback. Models without built-in settings use their catalogue defaults.

### Changed
- LTX-2.5 is now the default video model; LTX-2.3 stays available. Video › Generate lists LTX-2.5 22B first, with its own resolution presets. Video › Generate From Audio gets a **Model** parameter (LTX-2.5 22B or LTX-2.3 22B) instead of always using LTX-2.3. The new defaults apply to nodes added from now on (node version 1.1); workflows saved before keep running on LTX-2.3.
- The node now calls the deAPI API v2 (`https://api.deapi.ai/api/v2`) instead of the retired API v1. Operation names and parameters stay the same, except where noted below. See `docs/api-v2-migration.md`.
- Transcription uses `WhisperLargeV3Ct2`; the old `WhisperLargeV3` model is retired and was rejected by the API.
- Transcription results now include `transcription` (plain text) and, when available, `language` and `segments` in the output JSON. The transcript file is still attached as binary data.
- Video and audio transcription accept a Timestamp Level option (segment or word).
- Multipart booleans are sent as `1` / `0`.
- Dashboard links point to `app.deapi.ai` (webhook settings, billing).
- Video Generate no longer sends steps and guidance to LTX-2.3, nor guidance to LTX-Video 0.9.8: the model catalogue marks them as not taking those parameters.
- The credential test calls `GET /api/v2/key`.
- The credential's Webhook Secret is optional. Operations that wait for a webhook, and the deAPI Trigger, stop with a clear error when it is empty.
- The Resource list is sorted alphabetically (lint rule for five or more options); the default stays Image.
- Errors are always thrown as n8n node errors (`NodeApiError` / `NodeOperationError`).
- Node categories set to `Marketing & Content` (deAPI, deAPI Trigger) and `Development` (deAPI Chat Model), as the current community-node rules require.
- Operation names no longer repeat the resource shown above them: Image › Generate / Upscale, Video › Generate / Transcribe / Upscale, Audio › Transcribe. Only the displayed names changed; saved workflows keep working.
- Node and credential icons use the themed `{ light, dark }` form (same icon for both).
- Development: `@n8n/node-cli` and `n8n-workflow` updated; `npm run lint` and `@n8n/scan-community-package` pass.

### Breaking
- Video › Replace removed: the model was retired; use deAPI's video animation with reference images/videos (`POST /api/v2/videos/animations`, see https://docs.deapi.ai). Workflows saved with it stop with that message.
- Image and Video Prompt Booster: the API v1 boosters were removed upstream. Both operations now call the unified prompt booster and take a new **Target Model** parameter (defaults: FLUX.2 Klein 4B for images, LTX-2.3 22B for video). The booster returns 422 for a model without a prompt guide.
- Video Generate: LTX-2 19B is no longer offered and was removed from the list. Workflows that still select it run on LTX-2.3 22B.

## [0.4.0] - 2026-04-29

### Added
- Video upscaling (RealESRGAN Video, FlashVSR Tiny)

## [0.3.0] - 2026-04-01

### Added
- Video person replacement with a reference character image (Wan2.2-Animate 14B)

## [0.2.0] - 2026-03-18

### Added
- Text-to-speech generation (Kokoro, Chatterbox, Qwen3 TTS Custom Voice, Qwen3 TTS Voice Design)
- Voice cloning from reference audio (Qwen3 TTS VoiceClone)
- Video generation from audio (LTX-2.3 22B Distilled INT8)
- New video generation model: LTX-2.3 22B Distilled INT8

### Changed
- Default aspect ratio for video generation changed to landscape

## [0.1.0] - 2026-02-17

### Added
- Image generation (FLUX.1 Schnell, FLUX.2 Klein 4B, Z-Image Turbo)
- Image background removal (Ben2)
- Image upscaling (RealESRGAN x4)
- Video generation from text and image(s) (LTX-Video 0.9.8, LTX-2 19B)
- Video transcription from URL and file (Whisper Large V3)
- Audio transcription (Whisper Large V3)
- Image prompt booster
- Video prompt booster
- deAPI Trigger node for webhook-based event handling
- Webhook signature verification (HMAC-SHA256)
- Binary data download for generated content
