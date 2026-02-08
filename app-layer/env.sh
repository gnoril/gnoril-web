#!/bin/sh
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
if echo "$VITE_API_BASE_URL" | grep -q "^http"; then
    echo "Detected absolute API URL ($VITE_API_BASE_URL). Using localhost for internal proxy upstream to prevent startup errors in environments without api-gateway DNS."
    export API_GATEWAY_HOST=${API_GATEWAY_HOST:-127.0.0.1}
else
    echo "Detected relative or empty API URL. Using 'api-gateway' as default upstream."
    export API_GATEWAY_HOST=${API_GATEWAY_HOST:-api-gateway}
fi

echo "Using API_GATEWAY_HOST: $API_GATEWAY_HOST, PORT: $PORT"
# Substitute both PORT and API_GATEWAY_HOST in nginx config
envsubst '${PORT}${API_GATEWAY_HOST}' < /etc/nginx/conf.d/default.conf.template > /etc/nginx/conf.d/default.conf

# Start Nginx
exec nginx -g "daemon off;"
