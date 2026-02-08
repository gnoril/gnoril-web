#!/bin/sh
# Set PORT default if not provided (Cloud Run sets this)
export PORT=${PORT:-8080}

echo "Using PORT: $PORT"

# Substitute PORT in nginx config
envsubst '${PORT}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf

# Start Nginx
exec nginx -g "daemon off;"
