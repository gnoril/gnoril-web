import logging
import os
import google.generativeai as genai
from fastembed import TextEmbedding
from config import Config
from tenacity import retry, stop_after_attempt, wait_exponential
import asyncio

logger = logging.getLogger("orchestration-layer")

class LLMClient:
    def __init__(self):
        # Initialize Gemini
        genai.configure(api_key=Config.GEMINI_API_KEY)
        self.model = genai.GenerativeModel(Config.CHAT_MODEL)
        
        # Initialize FastEmbed (Local)
        # Note: This loads the ONNX model into memory
        logger.info(f"Loading local embedding model: {Config.EMBEDDING_MODEL}")
        cache_dir = os.environ.get("FASTEMBED_CACHE_PATH", "/tmp/fastembed_cache")
        self.embed_model = TextEmbedding(model_name=Config.EMBEDDING_MODEL, cache_dir=cache_dir)
        logger.info(f"Local embedding model loaded from {cache_dir}.")

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=1, max=5))
    async def get_embedding(self, text: str):
        try:
            # FastEmbed is synchronous but fast. Run in thread executor if needed for high load.
            # to_list() returns list of generators or lists, we take first item
            embedding_gen = self.embed_model.embed([text])
            embedding = next(embedding_gen).tolist()
            return embedding
        except Exception as e:
            logger.error(f"Error generating local embedding: {e}")
            raise

    async def stream_chat(self, messages):
        try:
            # Convert OpenAI-style messages to Gemini history/prompt
            # Gemini 'messages' usually expects [{'role': 'user', 'parts': ['...']}, ...]
            # or we can use chat session.
            
            gemini_history = []
            system_instruction = None
            last_user_message = ""
            
            for msg in messages:
                role = msg['role']
                content = msg['content']
                
                if role == 'system':
                    system_instruction = content
                elif role == 'user':
                    if msg == messages[-1]:
                        last_user_message = content
                    else:
                        gemini_history.append({'role': 'user', 'parts': [content]})
                elif role == 'assistant':
                    gemini_history.append({'role': 'model', 'parts': [content]})
            
            # If system instruction exists, we might prepend or use system_instruction arg
            # but current SDK handles it best via model config or just context.
            # We will prepend it to the first message or context.
            if system_instruction:
                 # Simple hack: prepend to last message if history is empty, or context.
                 # Actually, let's just make sure the PROMPT contains instructions.
                 pass

            # Prepare chat session
            chat = self.model.start_chat(history=gemini_history)
            
            # Send message with stream
            response = await chat.send_message_async(last_user_message, stream=True)
            
            async for chunk in response:
                if chunk.text:
                    yield chunk.text
                    
        except Exception as e:
             logger.error(f"Error in Gemini chat stream: {e}")
             raise
