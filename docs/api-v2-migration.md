# Migration to deAPI API v2

The node used the retired native API v1 (`https://api.deapi.ai/api/v1/client`). This page maps every
operation to API v2 (`https://api.deapi.ai/api/v2`, reference: <https://docs.deapi.ai/api/v2/overview>).

## Transport

| | v1 | v2 |
|---|---|---|
| Base URL | `https://api.deapi.ai/api/v1/client` | `https://api.deapi.ai/api/v2` |
| Auth | `Authorization: Bearer <key>` | same |
| Headers | – | `Accept: application/json` on every request (without it a validation error can come back as an HTML redirect) |
| Submit response | `{"data": {"request_id": "…"}}` | same |
| Job status | `GET /request-status/{id}` | `GET /jobs/{id}` (`status`, `result_url`, `result`, `price`, `error_reason`, `retryable`, …) |
| Webhooks | `webhook_url` per request, signed with the account secret | same events (`job.processing`, `job.completed`, `job.failed`), same `X-DeAPI-Signature`; optional per-request `webhook_secret` |
| Credential test | `GET /models?per_page=15&page=1` | `GET /key` (any key role) |
| Price quotes | `POST /<endpoint>/price-calculation` | `POST /<endpoint>/price` (the node does not call them) |

The node keeps its "wait for the webhook" pattern: submit with `webhook_url = $execution.resumeUrl + '/webhook'`,
put the execution to wait, resume on `job.completed` / `job.failed`.

## Operations

| Node operation | v1 | v2 | Field changes |
|---|---|---|---|
| Image › Generate | `POST /txt2img` (JSON) | `POST /images/generations` (JSON) | none |
| Image › Remove Background | `POST /img-rmbg` (multipart) | `POST /images/background-removals` | none (`image`, `model`) |
| Image › Upscale | `POST /img-upscale` (multipart) | `POST /images/upscales` | none |
| Image › Edit (new) | – | `POST /images/edits` (multipart) | `image`, `prompt`, `model`, `steps`, `seed`, optional `negative_prompt` |
| Image › Extract Text (OCR, new) | – | `POST /images/ocr` (multipart) | `image`, `model`, optional `language`, `format`; `return_result_in_response` |
| Video › Generate (text) | `POST /txt2video` (JSON) | `POST /videos/generations` (JSON) | none |
| Video › Generate (image) | `POST /img2video` (multipart) | `POST /videos/animations` (multipart) | none (`first_frame_image`, `last_frame_image`) |
| Video › Generate From Audio | `POST /aud2video` (multipart) | `POST /videos/audio-syncs` | none |
| Video › Replace | `POST /videos/replace` (multipart) | removed: the model was retired; use `POST /videos/animations` with reference images/videos | – |
| Video › Upscale | `POST /vid-upscale` (multipart) | `POST /videos/upscales` | none |
| Video › Transcribe (URL) | `POST /vid2txt` (JSON, `video_url`) | `POST /audio/transcriptions` (JSON) | `video_url` → `source_url` |
| Video › Transcribe (file) | `POST /videofile2txt` (multipart, `video`) | `POST /audio/transcriptions` (multipart) | `video` → `source_file` |
| Video › Describe (new) | – | `POST /videos/descriptions` (multipart) | `video_url` or `video_file`, `model` (`Marlin_2B`), optional `preset`, `include_metadata`; `return_result_in_response` |
| Audio › Generate Speech | `POST /txt2audio` (JSON) | `POST /audio/speech` (JSON) | none |
| Audio › Clone a Voice | `POST /txt2audio` (multipart, `ref_audio`) | `POST /audio/speech` (multipart) | none |
| Audio › Transcribe (async) | `POST /audiofile2txt` (multipart, `audio`) | `POST /audio/transcriptions` (multipart) | `audio` → `source_file` |
| Audio › Transcribe (Fast mode, new) | – | `POST /audio/transcriptions/sync` (multipart) | `source_file`, `model` (`FluidSpeechPro`), `include_ts`, `ts_level`; transcript in the HTTP response, no webhook |
| Audio › Generate Music (new) | – | `POST /audio/music` (JSON) | `caption`, `lyrics`, `duration`, `inference_steps` (8), `guidance_scale` (1), `seed`, `format` (`mp3`), `model`, optional `bpm`, `keyscale`, `timesignature`, `vocal_language` |
| Prompt › Image Prompt Booster | `POST /prompt/image` (JSON) | `POST /prompts/enhancements` (multipart) | adds `type: images.generations` and `model_slug` |
| Prompt › Video Prompt Booster | `POST /prompt/video` (multipart) | `POST /prompts/enhancements` (multipart) | adds `type: videos.generations` and `model_slug` |
| Web › Search (new) | – | `POST /web/search` (JSON) | `query`, `mode`, `limit`, `goal`, `only_domains`, `skip_domains`, `published_after`, `published_before`, `country`, `include` (`text`, `excerpts`, `summary`, `freshness_hours`); synchronous, `cost` in the response |
| Web › Get Contents (new) | – | `POST /web/contents` (JSON) | `urls`, `text`, `excerpts`, `summary`, `freshness_hours`; synchronous, per-page `status` |
| Text › Create Embeddings (new) | – | `POST /embeddings` (JSON) | `input`, `model`; `return_result_in_response` |

### Transcription model

v1 operations sent `model: WhisperLargeV3`, which is retired (HTTP 410). v2 uses `WhisperLargeV3Ct2` by default. Its
result is a JSON document (`text`, `language`, `segments`, …); the node downloads `result_url` on `job.completed`
and adds `transcription` (plain text) and, when present, `language` and `segments` to the output item.

### Video models

`Ltx2_19B_Dist_FP8` (LTX-2 19B) is no longer offered. It is removed from the model list; saved workflows that still
select it are sent as `Ltx2_3_22B_Dist_INT8` (LTX-2.3 22B), which takes the same sizes and frame counts.

`Ltx2_5_22B_Dist_INT8` (LTX-2.5 22B) is the default video model of Video › Generate and Video › Generate From Audio
from node version 1.1; LTX-2.3 stays available. Like LTX-2.3 it runs at 24 fps and takes no steps or guidance; it has
its own resolution presets. n8n does not save parameters left at their default, so nodes of version 1 keep LTX-2.3 as
the default and saved workflows do not switch model.

### Text results on `job.completed`

The webhook carries only `result_url`. For operations that produce text (transcription, OCR, video description,
embeddings) the node downloads that file and parses it into JSON fields. If the file cannot be read, the node reads
`GET /jobs/{id}` (`result`, filled because the job is submitted with `return_result_in_response: true`).

## Model lists

Model dropdowns are loaded from `GET /models?filter[inference_types]=<type>&limit=100` (all pages), with the
built-in lists as a fallback. `FluidSpeechPro` (Fast transcription, `audio_sync2text`) is a static default, so
the operation works without loading the list.

## Dashboard links

`https://deapi.ai/settings/webhooks` → `https://app.deapi.ai/settings/webhooks`,
`https://deapi.ai/billing` → `https://app.deapi.ai/billing`.

## Chat (LLM)

Chat is served only through the OpenAI-compatible API (`https://oai.deapi.ai/v1`), not through API v2. The package
adds a `deAPI Chat Model` sub-node for AI Agent / LLM Chain nodes (n8n 2.16 or newer); on older n8n use the built-in
OpenAI Chat Model node with the deAPI base URL. See the README.
