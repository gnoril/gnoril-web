#!/bin/bash

# Extract current cookie secret from docker-compose.yaml
COOKIE_SECRET=$(grep -o '"super-secret-secret-that-is-32-bytes-long"' /home/ahmed/work/gnoril-core-services/docker-compose.yaml | sed 's/"//g')

# Create .env file in project root
echo "KRATOS_COOKIE_SECRET=$COOKIE_SECRET" > /home/ahmed/work/gnoril-core-services/.env

# Verify file creation
echo "✅ Created .env file with KRATOS_COOKIE_SECRET"
echo "Content:"
cat /home/ahmed/work/gnoril-core-services/.env

# Update task status
# This will be handled by the orchestrator