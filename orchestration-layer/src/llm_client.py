import logging
import os
from openai import AsyncOpenAI
from fastembed import TextEmbedding
from config import Config
from tenacity import retry, stop_after_attempt, wait_exponential

logger = logging.getLogger("orchestration-layer")


class LLMClient:
    def __init__(self):
        # Initialize OpenAI-compatible client (API key can be configured via frontend Settings UI)
        self.client = AsyncOpenAI(
            api_key=Config.LLM_API_KEY or "configure-in-settings",
            base_url=Config.LLM_BASE_URL,
        )
        self.chat_model = Config.CHAT_MODEL
        logger.info(f"Initialized OpenAI-compatible LLM client: model={self.chat_model}, base_url={Config.LLM_BASE_URL}")

        # Initialize FastEmbed (Local)
        logger.info(f"Loading local embedding model: {Config.EMBEDDING_MODEL}")
        cache_dir = os.environ.get("FASTEMBED_CACHE_PATH", "/tmp/fastembed_cache")
        self.embed_model = TextEmbedding(model_name=Config.EMBEDDING_MODEL, cache_dir=cache_dir)
        logger.info(f"Local embedding model loaded from {cache_dir}.")

    @staticmethod
    def _format_messages(messages):
        formatted = []
        for msg in messages:
            role = msg.get("role", "user")
            if role not in ("system", "user", "assistant", "tool"):
                role = "user"
            entry = {"role": role, "content": msg.get("content")}
            if role == "assistant" and msg.get("tool_calls"):
                entry["tool_calls"] = msg["tool_calls"]
                if entry["content"] is None:
                    entry["content"] = ""
            elif role == "tool":
                entry["tool_call_id"] = msg.get("tool_call_id", "")
                if entry["content"] is None:
                    entry["content"] = ""
            else:
                if entry["content"] is None:
                    entry["content"] = ""
            formatted.append(entry)
        return formatted

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=1, max=5))
    async def get_embedding(self, text: str):
        try:
            embedding_gen = self.embed_model.embed([text])
            embedding = next(embedding_gen).tolist()
            return embedding
        except Exception as e:
            logger.error(f"Error generating local embedding: {e}")
            raise

    def _resolve_client_and_model(self, llm_config=None):
        """Return (AsyncOpenAI client, model_name), honoring per-user overrides if provided."""
        if not llm_config:
            return self.client, self.chat_model

        base_url = (llm_config.get("base_url") or llm_config.get("baseUrl") or "").strip() or Config.LLM_BASE_URL
        api_key = (llm_config.get("api_key") or llm_config.get("apiKey") or "").strip() or Config.LLM_API_KEY
        model = (llm_config.get("model") or "").strip() or self.chat_model

        if base_url == Config.LLM_BASE_URL and api_key == Config.LLM_API_KEY:
            return self.client, model

        return AsyncOpenAI(api_key=api_key, base_url=base_url), model

    async def chat_with_tools(self, messages, tools=None, llm_config=None):
        """
        Send a message to the OpenAI-compatible model with optional tools.
        Returns the ChatCompletion response object.
        """
        try:
            client, model = self._resolve_client_and_model(llm_config)
            formatted_messages = self._format_messages(messages)
            kwargs = {
                "model": model,
                "messages": formatted_messages,
            }
            if tools:
                kwargs["tools"] = tools
                kwargs["tool_choice"] = "auto"

            response = await client.chat.completions.create(**kwargs)
            return response
        except Exception as e:
            logger.error(f"Error in LLM chat with tools: {e}")
            raise

    async def stream_chat(self, messages, llm_config=None):
        """
        Stream chat response from the OpenAI-compatible API.
        Yields text deltas as they arrive.
        """
        try:
            client, model = self._resolve_client_and_model(llm_config)
            formatted_messages = self._format_messages(messages)
            stream = await client.chat.completions.create(
                model=model,
                messages=formatted_messages,
                stream=True,
            )

            async for chunk in stream:
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta
                if delta and delta.content:
                    yield delta.content
        except Exception as e:
            logger.error(f"Error streaming LLM chat: {e}")
            raise
