![Banner image](https://github.com/user-attachments/assets/398eeb5d-cbf7-452c-96ae-825850c32730)

# n8n-nodes-deapi

[![npm version](https://img.shields.io/npm/v/n8n-nodes-deapi.svg)](https://www.npmjs.com/package/n8n-nodes-deapi)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

This is an n8n community node that lets you use [deAPI](https://deapi.ai/) in your n8n workflows.

deAPI is a unified API platform providing instant access to open-source AI models (FLUX, LTX Video, Whisper and more) through a decentralized GPU network. One API key to access thousands of GPUs with up to 20x lower costs.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

## Credentials

To use this node, you need to configure the following credentials:

| Field | Description |
|-------|-------------|
| **API Key** | Your deAPI API key. Get it from the [deAPI Quickstart Guide](https://docs.deapi.ai/quickstart#2-obtain-your-api-key). |
| **Webhook Secret** | Secret used to verify webhook signatures. Configure it at [deAPI Webhook Settings](https://app.deapi.ai/settings/webhooks). Optional: only operations that wait for a webhook and the deAPI Trigger need it (they stop with a clear error without it); the chat model, the prompt boosters and Fast transcription do not. |

## Operations

### Image

| Operation | Description | Models |
|-----------|-------------|--------|
| **Edit** | Change an image as described by a text prompt | FLUX.2 Klein 4B, Qwen-Image-Edit Plus |
| **Extract Text (OCR)** | Read the text in an image | LightOnOCR-3 4B (and other OCR models in your catalogue) |
| **Generate** | Generate an image from a text prompt | FLUX.1 Schnell, FLUX.2 Klein 4B, Z-Image Turbo |
| **Remove Background** | Remove the background from an image | Ben2 |
| **Upscale** | Increase image resolution by 4x | RealESRGAN x4 |

### Video

| Operation | Description | Models |
|-----------|-------------|--------|
| **Describe** | List what happens on screen, with timestamps (URL or file; reads the picture, not the audio) | Marlin 2B |
| **Generate** | Generate a video from text or image(s) | LTX-2.5 22B (default), LTX-Video 0.9.8, LTX-2.3 22B |
| **Generate From Audio** | Generate a video conditioned on an audio file and text prompt | LTX-2.5 22B (default), LTX-2.3 22B |
| **Transcribe** | Transcribe video to text (YouTube, X, Twitch, Kick, TikTok, Instagram URLs or file upload) | Whisper Large V3 (CTranslate2) |
| **Upscale** | Upscale video resolution using AI super-resolution | RealESRGAN Video, FlashVSR Tiny |

### Audio

| Operation | Description | Models |
|-----------|-------------|--------|
| **Clone a Voice** | Clone a voice from a reference audio and generate speech | Qwen3 TTS VoiceClone |
| **Generate Music** | Generate a music track from a description and optional lyrics | ACE-Step 1.5 XL Turbo (and other music models in your catalogue) |
| **Generate a Speech** | Convert text to speech audio | Kokoro, Chatterbox, Qwen3 TTS Custom Voice, Qwen3 TTS Voice Design |
| **Transcribe** | Transcribe an audio file to text: regular (Asynchronous, any length) or Fast for short audio clips | Whisper Large V3 (CTranslate2), FluidSpeech Pro (Fast) |

### Prompt

| Operation | Description |
|-----------|-------------|
| **Image Prompt Booster** | Optimize a prompt for a text-to-image model (choose the target model) |
| **Video Prompt Booster** | Optimize a prompt for a text/image-to-video model (choose the target model) |

### Text

| Operation | Description | Models |
|-----------|-------------|--------|
| **Create Embeddings** | Turn text (or an array of texts) into embedding vectors | BGE M3 |

### Web

| Operation | Description |
|-----------|-------------|
| **Search** | Search the live web; optionally get each result's clean text, the most relevant excerpts and an AI-written summary. Filters: domains, publication dates, country preference |
| **Get Contents** | Read known pages (one or more URLs) as clean text, excerpts or a summary |

Web operations answer right away (no webhook, no waiting). By default every result becomes its own item; every
item carries `request_id` and `call_cost`, the USD charged for the whole call. Get Contents keeps each page's
`status`: pages that could not be read (`not_found`, `timeout`, `blocked`, `unknown` with an optional `reason`, …)
stay in the output and are not charged. Prices: [deAPI pricing](https://docs.deapi.ai/pricing).

Web search is in limited availability; accounts without access get a 404.

### Model lists

The model dropdowns (image generation and editing, OCR, video generation, speech, music, embeddings) are loaded
from your account's model catalogue (`GET /api/v2/models`), so new models show up without a node update. When
the catalogue cannot be read, the node shows its built-in list. For a model the node has no built-in settings
for, it uses the model's own defaults from the catalogue (size, steps, frames, voice). The prompt boosters keep a
fixed list of models that have a prompt guide, and Fast transcription uses its own model, which the catalogue
does not list.

## Chat Model

The package includes a **deAPI Chat Model** sub-node. Connect it to an **AI Agent**, **Basic LLM Chain** or any
other node that takes a chat model. It uses the deAPI OpenAI-compatible API (`https://oai.deapi.ai/v1`) with the
same deAPI credential (only the API key is used).

| Parameter | Description |
|-----------|-------------|
| **Model** | Loaded from `GET /v1/models` (chat models only). Defaults to `seed-2.0-mini`, the cheapest one |
| **Maximum Number of Tokens** | Upper limit for the answer (reasoning tokens count toward it) |
| **Reasoning Effort** | `none`, `minimal`, `low`, `medium`, `high`, `xhigh` (Extra High) or `max`. `none` turns reasoning off on most models. Not every model accepts every value (for example `glm-5.3` takes only `low`, `high` and `max`). Model Default sends nothing |
| **Sampling Temperature**, **Top P**, **Timeout** | Standard options |

The node never retries a chat request by itself, because deAPI bills every attempt. Streaming, tool calling (for
agents) and structured output work as with any OpenAI-compatible model. Prices and context sizes per model:
[deAPI pricing](https://docs.deapi.ai/pricing).

The chat model needs n8n 2.16 or newer (it is built on n8n's AI node SDK).

### Using n8n's built-in OpenAI Chat Model instead

On older n8n versions you can use the built-in **OpenAI Chat Model** node:

1. Create an **OpenAI** credential with your deAPI API key and set **Base URL** to `https://oai.deapi.ai/v1`.
2. In the OpenAI Chat Model node, pick the model **By ID** and enter a deAPI model, for example `seed-2.0-mini`.
   The list of chat models and their prices: [deAPI pricing](https://docs.deapi.ai/pricing).
3. If your n8n version offers a Responses API option, leave it off: deAPI serves Chat Completions only.

## How It Works

Generation operations (image, video, transcription) use a webhook-based waiting pattern:

1. The node submits a generation request to deAPI with a webhook URL
2. The workflow pauses while deAPI processes the request
3. When deAPI completes the job, it sends a webhook notification
4. The workflow resumes with the generated content (binary file or text)

This approach ensures efficient resource usage - the workflow doesn't actively poll for results.

A waiting execution resumes with a single deAPI webhook, so an operation that waits takes **one input item per
run**. With more than one item it stops with an error before sending anything. To process several items, put a
**Loop Over Items** node with Batch Size 1 in front of it. Operations that answer right away (Web, the prompt
boosters, Fast transcription) process every item.

Text results come back as JSON fields, and the result file is attached as binary data too:

- Transcription: `transcription` (plain text) and, when available, `language` and `segments` (with timestamps)
- Extract Text (OCR): `text`
- Video Describe and Create Embeddings: `result` (the parsed JSON document)

### Fast transcription (short audio clips)

Audio › Transcribe has a **Mode** parameter. **Fast (Short Audio Clips)** is fast transcription for short audio:
it sends the clip and gets the transcript in the same request, with no webhook and no waiting, and it works
without HTTPS. Use it for voice notes and commands when you need the text right away; the model detects the
language itself. The limits on clip length and size are on [docs.deapi.ai](https://docs.deapi.ai). For longer
audio use **Asynchronous** (regular transcription, the default). When a clip is too long, the node shows the API's message and points to the Asynchronous mode.

The output contains `transcription`, `language`, `duration` (seconds), `price` (USD) and, with timestamps on,
`ts_level` and `segments` (with `words` at word level).

If Fast transcription is not available for a request (HTTP 404, or 422 on `model`), the node says so and points to
the Asynchronous mode.

The node uses the deAPI [API v2](https://docs.deapi.ai/api/v2/overview). See
[`docs/api-v2-migration.md`](docs/api-v2-migration.md) for what changed from API v1.

## Compatibility

- Tested with n8n version 2.50.3
- The deAPI Chat Model sub-node needs n8n 2.16 or newer
- Webhook-based operations require n8n to be accessible via HTTPS (Fast transcription does not)

## Example Workflows

Two example workflows are included in [`examples/`](examples/):

- [`deAPI_web_chat.json`](https://raw.githubusercontent.com/deapi-ai/n8n-nodes-deapi/main/examples/deAPI_web_chat.json):
  Web search summarized by the deAPI Chat Model in a Basic LLM Chain, Web › Get Contents and Fast transcription.
  None of these waits for a webhook, so the API key is enough.
- [`deAPI_guide.json`](https://raw.githubusercontent.com/deapi-ai/n8n-nodes-deapi/main/examples/deAPI_guide.json):
  a selection of media operations (image, video, audio and prompt boosters) and the deAPI Trigger, built before version
  0.5.0. Its deAPI nodes are at node version 1, so its video nodes keep LTX-2.3 as the default model; nodes you
  add now get version 1.1 (LTX-2.5). Operations added later (Web, Fast transcription, the Chat Model, Text ›
  Create Embeddings) are not in it.

To use one:

1. Download the file from the GitHub repository
2. In n8n, go to **Workflows** > **Import from File** and select it
3. Set up your deAPI credential (API Key, plus the Webhook Secret for operations that wait for a webhook)
4. Explore the example nodes and sticky notes for usage instructions

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/community-nodes/)
- [deAPI Documentation](https://docs.deapi.ai/)
- [deAPI Website](https://deapi.ai/)
- [GitHub Repository](https://github.com/deapi-ai/n8n-nodes-deapi)

## License

[MIT](LICENSE)
