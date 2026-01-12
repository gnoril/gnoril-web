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

# Start Nginx
exec nginx -g "daemon off;"
