import sys
import os
import asyncio
import logging
import grpc

import gnoril_pb2_grpc
from service import AIService
from config import Config

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger("ai-service")

async def serve():
    server = grpc.aio.server()
    gnoril_pb2_grpc.add_AIServiceServicer_to_server(AIService(), server)
    address = f'[::]:{Config.PORT}'
    server.add_insecure_port(address)
    logger.info(f"AI Service starting on {address}")
    await server.start()
    await server.wait_for_termination()

if __name__ == '__main__':
    asyncio.run(serve())
