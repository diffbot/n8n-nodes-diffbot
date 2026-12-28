# @diffbot/n8n-nodes-diffbot

[![npm](https://img.shields.io/npm/v/@diffbot/n8n-nodes-diffbot)](https://www.npmjs.com/package/@diffbot/n8n-nodes-diffbot)
[![CI](https://github.com/diffbot/n8n-nodes-diffbot/actions/workflows/ci.yml/badge.svg)](https://github.com/diffbot/n8n-nodes-diffbot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An [n8n](https://n8n.io) community node for [Diffbot](https://www.diffbot.com). Search Diffbot's
**Knowledge Graph** of organizations, people and news, extract any web page as structured JSON or
Markdown, search the web, and get grounded answers from Diffbot's LLM. Every operation is read-only
and works as an AI Agent tool.

## Installation

**Self-hosted n8n:** go to **Settings → Community Nodes → Install** and enter
`@diffbot/n8n-nodes-diffbot`.

**Manual:** run `npm install @diffbot/n8n-nodes-diffbot` in `~/.n8n/nodes`, then restart n8n.

**Release candidates:** install `@diffbot/n8n-nodes-diffbot@next`.

See the [latest release](https://github.com/diffbot/n8n-nodes-diffbot/releases/latest) for what changed.

> Verified-listing and n8n Cloud availability is pending.

## Credentials

1. Get an API token at [app.diffbot.com](https://app.diffbot.com).
2. In n8n, create a **Diffbot API** credential and paste the token.

The token is sent only to `*.diffbot.com` hosts. The credential test calls the free account
endpoint, so testing costs no credits.

## Operations

| Resource        | Operation | Key parameters                                                       | Output                                                             |
| --------------- | --------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Web             | Search    | Query, Max Results, Snippet Length                                   | One item per result: title, pageUrl, content, date, score          |
| Page            | Extract   | URL, Page Type, Output Format, Max Characters                        | Simplified or raw JSON, or Markdown, one item per extracted object |
| Organization    | Search    | Name, Homepage, Industry, City, Country, employee and revenue ranges | Simplified or raw organization entities                            |
| Person          | Search    | Name, Employer, Title, City, Country                                 | Simplified or raw person entities                                  |
| News            | Search    | Mentions, Text, Title, Publisher, Language, Since, Until             | Simplified or raw articles, newest first                           |
| Knowledge Graph | Query     | DQL query, Max Results                                               | Simplified or raw entities                                         |
| LLM             | Ask       | Question, Response Format, JSON Schema                               | `answer` text, plus `json` in JSON mode                            |

Structured searches build safe DQL for you: values are always quoted and escaped. If a search finds
nothing, the node outputs zero items. Enable **Always Output Data** in the node settings if the
workflow must continue.

- **Page Extract** accepts only the listed page types, and only public `http(s)` URLs without a
  username or password. Simplified JSON keeps the fields that matter for each page type (for example
  price and SKU for products, `items` for lists, `posts` for discussions). **Fields** are added to the
  first result.
- **Person Search** with both Employer and Title matches one job that has both.
- **News Search** covers only about the last 6 months unless you set **Since** or **Until**. Dates more
  than 150 days old search the full archive, which is slower. News has no paging offset, because
  Diffbot does not support one for articles.

## Using with AI Agents

Add Diffbot as a tool on an AI Agent node and use ✨ **Let the model define** on the parameters the
model should fill: `query`, `url`, `name` or `homepage`, `mentions` and `since`, or `question`.

- Put `Today is {{ $now.toISODate() }}` in the agent's system message so it can use dates.
- Keep **Max Results** low to protect the agent's context.
- Prefer the Organization, Person and News searches over raw DQL; models write poor DQL.
- LLM Ask is for grounded research, not general chat.
- On older self-hosted n8n (1.79 to early 2.x), set `N8N_COMMUNITY_PACKAGES_ALLOW_TOOL_USAGE=true`.

## Example workflows

- [`examples/news-monitor.json`](examples/news-monitor.json): daily digest of news that mentions a company.
- [`examples/ai-agent-research.json`](examples/ai-agent-research.json): an AI Agent with web search, page extract and organization search tools.

Import them via **Import from File**, then select your Diffbot API credential.

## Limits, errors and costs

- Calls use Diffbot credits. See your plan at app.diffbot.com.
- On rate limits (HTTP 429) the node explains how long to wait; enable **Retry On Fail** in the node settings to retry automatically.
- **Max Results** is limited to 1–50 per call.
- Page text (Markdown and simplified JSON) is capped by **Max Characters** (default 20,000; 0 means no
  limit), and `truncated` tells you when text was cut. Simplified `items` (up to 25) and `posts` (up to 20) keep at most 500 characters each.
- Full article text in simplified News results is also capped by Max Characters, and all articles of
  one call share a budget of 100,000 characters.
- These caps do **not** apply with **Simplify** off (JSON and raw entities are returned in full), or to
  `full` web snippets when **Max Tokens** is 0. Keep Simplify on for AI agents.
- LLM Ask sets `truncated` when a text answer was cut off.

## Development

```bash
pnpm install
pnpm lint
pnpm test
pnpm build
pnpm dev   # needs Docker or Podman on n8n 3.x
```

`pnpm test` is offline. The live smoke test makes 7 real API calls and uses credits:

```bash
DIFFBOT_API_TOKEN=your-token pnpm test:live
```

In CI it runs from [`.github/workflows/live.yml`](.github/workflows/live.yml) on pushes to `main`, on
the 1st and 15th of each month and on manual dispatch, never on pull requests. It reads the
`DIFFBOT_API_TOKEN` repository secret.

## Releasing

See the header of [`.github/workflows/release.yml`](.github/workflows/release.yml).

## License

[MIT](LICENSE)
