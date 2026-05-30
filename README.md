# animus-subject-huggingface-models

Animus subject backend for Hugging Face Hub model metadata.

The plugin queries the Hugging Face Hub API, maps public model repositories into `huggingface.model` subjects, and supports local filtering by status, assignee, labels, author, pipeline task, library, tags, query text, and update time.

## Configuration

All settings are optional.

| Environment variable | Description |
| --- | --- |
| `HUGGINGFACE_SEARCH` | Model search query sent to the Hub API. |
| `HUGGINGFACE_AUTHOR` | Model author or organization filter. |
| `HUGGINGFACE_FILTER` | Hub tag filter such as `license:apache-2.0`. |
| `HUGGINGFACE_PIPELINE_TAG` | Pipeline task filter such as `text-generation`. |
| `HUGGINGFACE_LIBRARY` | Model library filter such as `transformers`. |
| `HUGGINGFACE_SORT` | Sort field. Defaults to `downloads`. |
| `HUGGINGFACE_DIRECTION` | Sort direction, `1` ascending or `-1` descending. Defaults to `-1`. |
| `HUGGINGFACE_API_URL` | Hub base URL. Defaults to `https://huggingface.co`. |
| `HUGGINGFACE_TOKEN` | Token for authenticated requests or higher rate limits. |
| `HUGGINGFACE_LOCAL_QUERY` | Local text query applied after fetch. |
| `HUGGINGFACE_LIMIT` | Maximum models to fetch, 1-100. Defaults to `25`. |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```

## Install

```bash
animus plugin install launchapp-dev/animus-subject-huggingface-models
```
