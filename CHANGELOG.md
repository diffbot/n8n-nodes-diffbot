# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.1.0] - 2026-12-19

### Added

- Diffbot node with Web Search, Page Extract, Organization Search, Person Search, News Search, Knowledge Graph DQL Query and LLM Ask; usable as an AI Agent tool.
- Diffbot API credential with free account-endpoint test.
- Input limits: an allowlist of page types, public URLs only, and bounds on result counts, offsets, timeouts and text size.
- News Search searches the article archive for dates more than 150 days old; without dates it covers about the last 6 months.
- Per-page-type simplified output, and clear errors for failed, cut-off or malformed responses.
