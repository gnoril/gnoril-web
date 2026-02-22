import sys
import os
import asyncio
import logging
import grpc

import gnoril_pb2_grpc
from service import OrchestrationLayer
from agent.nodes import init_singletons
from config import Config

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger("orchestration-layer")

async def serve():
    # Pre-load the embedding model and open the search-layer gRPC channel
    # before accepting any requests, so the first call isn't slow.
    init_singletons()

    server = grpc.aio.server()
    gnoril_pb2_grpc.add_AIServiceServicer_to_server(OrchestrationLayer(), server)
    address = f'[::]:{Config.PORT}'
    server.add_insecure_port(address)
    logger.info(f"Orchestration Layer starting on {address}")
    await server.start()
    await server.wait_for_termination()

if __name__ == '__main__':
    asyncio.run(serve())
