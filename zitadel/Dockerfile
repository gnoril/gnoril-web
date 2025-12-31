FROM ghcr.io/zitadel/zitadel:latest

# Copy configuration file to the container
COPY config.yaml /zitadel-config.yaml

# Expose the port Zitadel listens on (default 8080)
EXPOSE 8080

# Default command to start Zitadel
# We use start-from-init to ensure DB is initialized/migrated on startup
# --masterkeyFromEnv allows passing the masterkey via ZITADEL_MASTERKEY env var
CMD ["start-from-init", "--config", "/zitadel-config.yaml", "--masterkeyFromEnv"]
