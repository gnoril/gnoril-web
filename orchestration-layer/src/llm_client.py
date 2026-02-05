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

    async def chat_with_tools(self, messages, tools=None):
        """
        Send a message to the model with optional tools.
        Returns the full response object (which may contain function calls).
        """
        try:
            # Configure model with tools if provided
            model = self.model
            if tools:
                # Re-instantiate with tools? Or use `request_options`?
                # GenerativeModel supports tools in constructor.
                # We can construct a fresh model instance with tools for this turn.
                # Or pass tools to start_chat? start_chat doesn't take tools in v1beta?
                # It does in newer versions. Let's try passing tool config to model.
                from google.generativeai.types import Tool
                model = genai.GenerativeModel(Config.CHAT_MODEL, tools=tools)
            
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
                    # Check if previous message had tool calls? 
                    # For simplicity, just text parts for now.
                    gemini_history.append({'role': 'model', 'parts': [content]})
                elif role == 'tool':
                     # Handle tool outputs if we are in a loop
                     gemini_history.append({'role': 'function', 'parts': [content]}) # Check Generic Syntax

            # If system instruction, prepend to history as user or model? 
            # Gemini supports system_instruction on model init.
            if system_instruction:
                 if tools:
                     model = genai.GenerativeModel(Config.CHAT_MODEL, tools=tools, system_instruction=system_instruction)
                 else:
                     model = genai.GenerativeModel(Config.CHAT_MODEL, system_instruction=system_instruction)

            chat = model.start_chat(history=gemini_history)
            response = await chat.send_message_async(last_user_message)
            return response
            
        except Exception as e:
             logger.error(f"Error in Gemini chat with tools: {e}")
             raise

    async def stream_chat(self, messages):
        """
        Stream chat response from Gemini.
        Yields text deltas as they arrive.
        """
        try:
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
            
            model = self.model
            if system_instruction:
                model = genai.GenerativeModel(Config.CHAT_MODEL, system_instruction=system_instruction)
            
            chat = model.start_chat(history=gemini_history)
            response = await chat.send_message_async(last_user_message, stream=True)
            
            async for chunk in response:
                if chunk.text:
                    yield chunk.text
                    
        except Exception as e:
            logger.error(f"Error streaming Gemini chat: {e}")
            raise
