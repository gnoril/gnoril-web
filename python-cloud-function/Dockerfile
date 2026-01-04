# Use the official Python image.
# https://hub.docker.com/_/python
FROM python:3.11-slim

# Allow statements and log messages to immediately appear in the Cloud Run logs
ENV PYTHONUNBUFFERED True

# Copy application dependency manifests to the container image.
# Copying this separately prevents re-running pip install on every code change.
COPY requirements.txt ./

# Install production dependencies.
RUN pip install --no-cache-dir -r requirements.txt

# Copy local code to the container image.
ENV APP_HOME /app
ENV DATA_DIR /app/oz_hipporag_index
WORKDIR $APP_HOME
COPY . ./

# Download models during build
RUN python scripts/download_models.py

# Run the web service on container startup.
CMD exec uvicorn main:app --host 0.0.0.0 --port $PORT
