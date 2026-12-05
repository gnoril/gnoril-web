<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/gnoril/gnoril-web/main/app-layer/public/gnoril-light.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/gnoril/gnoril-web/main/app-layer/public/gnoril.png" />
    <img src="https://raw.githubusercontent.com/gnoril/gnoril-web/main/app-layer/public/gnoril.png" alt="Gnoril Logo" width="96" />
  </picture>
</p>

<p align="center">
  <img src="assets/gnoril-demo.gif" alt="Gnoril Demo" width="100%" />
</p>

<p align="center">
  <strong>Read deeply. Converse with your books.</strong><br />
  An open-source, self-hostable EPUB &amp; PDF reader with an AI reading companion grounded in the exact pages you're reading.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-blue.svg" alt="License: Apache 2.0" /></a>
  <img src="https://img.shields.io/badge/docker-ready-2496ED.svg" alt="Docker Ready" />
  <img src="https://img.shields.io/badge/LLM-OpenAI--Compatible-10a37f.svg" alt="OpenAI Compatible" />
</p>

---

## Why Gnoril?

Most reading apps stop at displaying text. Most AI tools answer from vague memory—and spoil the ending while they're at it.

**Gnoril** brings your library, highlights, and an intelligent reading companion into one calm workspace. Ask a question about a character, summarize a chapter, or unpack a dense passage—and get answers backed by clickable citations that jump straight back to the source.

---

## Key Features

- **Calm, Distraction-Free Reading (EPUB & PDF)**
  Customize font family (Sans, Serif, Mono), font size, line height, margins, alignment, paged/scrolled layout, and light or dark mode—all persisted automatically across sessions.
- **Chat Grounded in Your Book**
  Ask questions about themes, events, quotes, or entire chapters. Gnoril searches your book, reads surrounding context progressively when needed, and cites the exact passages it used.
- **Knows Where You Are**
  Gnoril tracks your reading position so it can explain the passage you're currently on—and avoid spoiling chapters you haven't reached yet.
- **Highlights & Notes**
  Highlight passages in multiple colors, attach inline notes, and review or ask questions about your highlights directly in chat.
- **Bring Your Own AI Model**
  No vendor lock-in. Open **Settings** in the sidebar and connect any OpenAI-compatible provider—**Groq**, **Google Gemini**, **OpenAI**, **OpenRouter**, or a local **Ollama** instance.
- **Private & Self-Hostable**
  Book indexing and search run locally on your own machine or server. Optional chapter summarization on upload can be toggled on or off anytime in Settings.

---

## Quick Start

All you need is [Docker](https://docs.docker.com/get-docker/)—no `.env` files required to get started.

```bash
git clone https://github.com/gnoril/gnoril-web.git
cd gnoril-web
docker compose up -d
```

1. Open **http://localhost:8091** in your browser.
2. Open **Settings** from the left sidebar and enter your **Base URL**, **API Key**, and **Model** (or pick a quick preset).
3. Upload an EPUB or PDF and start reading.

---

## License

Gnoril is open-source software licensed under the [Apache License 2.0](LICENSE).
