#!/bin/sh
set -e
# Recreate config file
rm -rf /usr/share/nginx/html/env.js
touch /usr/share/nginx/html/env.js

echo "Generating env.js config..."
echo "VITE_API_BASE_URL: '${VITE_API_BASE_URL}'"

# Add assignment
echo "window.ENV = {" >> /usr/share/nginx/html/env.js

# Read VITE_ variables and add them to window.ENV
# We explicitly list them to avoid leaking secrets, or we can dump specific ones.
# Providing defaults if missing to avoid "undefined" string

echo "  VITE_API_BASE_URL: \"${VITE_API_BASE_URL:-}\"," >> /usr/share/nginx/html/env.js
# Ensure other vars are passed too
echo "  VITE_RAG_API_URL: \"${VITE_RAG_API_URL:-}\"," >> /usr/share/nginx/html/env.js
echo "  VITE_RAG_API_TOKEN: \"${VITE_RAG_API_TOKEN:-}\"" >> /usr/share/nginx/html/env.js

echo "};" >> /usr/share/nginx/html/env.js

echo "Content of env.js:"
cat /usr/share/nginx/html/env.js

echo "Generating nginx config..."
# Set PORT default if not provided (Cloud Run sets this)
export PORT=${PORT:-8080}

# Auto-detect upstream based on VITE_API_BASE_URL
if [ -z "${API_GATEWAY_URL}" ]; then
    if echo "$VITE_API_BASE_URL" | grep -q "^http"; then
        echo "Detected absolute API URL ($VITE_API_BASE_URL). Using localhost for internal proxy upstream to prevent startup errors in environments without api-gateway DNS."
        export API_GATEWAY_URL=${VITE_API_BASE_URL}
    else
        echo "Detected relative or empty API URL. Using 'http://api-gateway:8085' as default upstream (Docker Compose)."
        export API_GATEWAY_URL="http://api-gateway:8085"
    fi
fi

echo "Using API_GATEWAY_URL: $API_GATEWAY_URL, PORT: $PORT"

# Replace variables using sed to avoid envsubst dependency issues
# We use | as delimiter to avoid conflict with / in URLs
# Handle both $VAR and ${VAR} syntax
sed -e "s|\${PORT}|$PORT|g" \
    -e "s|\$PORT|$PORT|g" \
    -e "s|\${API_GATEWAY_URL}|$API_GATEWAY_URL|g" \
    -e "s|\$API_GATEWAY_URL|$API_GATEWAY_URL|g" \
    /etc/nginx/conf.d/default.conf.template > /etc/nginx/conf.d/default.conf

# Verify config
echo "Generated Nginx Configuration:"
cat /etc/nginx/conf.d/default.conf
echo "Testing Nginx configuration..."
nginx -t

# Start Nginx
exec nginx -g "daemon off;"
