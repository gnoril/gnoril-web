# Auth Layer Setup (Zitadel)

The Auth Layer runs on [Zitadel](https://zitadel.com/), an open-source Identity Management System. It handles user registration, login, and token issuance (OIDC/OAuth2).

## Prerequisites

- **Docker & Docker Compose**: Ensure the `postgres` and `zitadel` services are defined in your `docker-compose.yaml`.
- **Domain Name (Optional but Recommended)**: For local testing, we often use `localhost` or `127.0.0.1`.

## 1. Initial Configuration

The `zitadel` service in our `docker-compose.yaml` is pre-configured with the following defaults:

- **External Domain**: `zitadel`
- **External Port**: `8084` (Mapped to internal `8080`)
- **Admin Credentials**:
    - User: `admin@gnoril.127.0.0.1`
    - Pass: `Admin123!`

### Environment Variables

| Variable | Description | Default |
| :--- | :--- | :--- |
| `ZITADEL_MASTERKEY` | Master key for database encryption. Must be 32 chars. | `a-very-secret-master-key-32chars` |
| `ZITADEL_EXTERNALSECURE` | Set to `false` for local HTTP (non-TLS) dev. | `false` |

## 2. Bootstrapping

We use an initialization container or script (`init-zitadel-db.sh`) to prep the database.

1.  **Start Services**:
    ```bash
    docker compose up -d postgres zitadel
    ```
2.  **Wait for Initialization**:
    Zitadel takes about 1-2 minutes to start up for the first time as it runs database migrations.

## 3. Configure Zitadel Applications

Follow these steps to configure Zitadel for the Gnoril platform.

### Step 1: Create a Project (if you don't have one)

1. Go to your Zitadel Console (e.g. `https://dev-auth.gnoril.com` or `http://127.0.0.1:8084/ui/console/`)
2. Navigate to **Projects** → **Create New Project**
3. Name it (e.g., "Gnoril")
4. Note the **Project ID** (you'll need this for `ZITADEL_PROJECT_ID`)

### Step 2: Create the API Application (for Backend Token Introspection)

1. Inside your Project → **Applications** → **New**
2. Choose **API** type
3. Name it (e.g., "API Gateway Backend")
4. For Authentication Method, select **Private Key JWT**
5. Click **Create**

### Step 3: Download the Key

1. After creation, you'll be on the Application details page
2. Go to **Keys** tab → **Add Key**
3. Select **JSON** format
4. Click **Create** → **Download**
5. This gives you the `ZITADEL_KEY_JSON` content (save to `api-gateway/internal/auth/zitadel-key.json` for local)

### Step 4: Create the Web Application (for User Login Flow)

1. Same Project → **Applications** → **New**
2. Choose **Web** type
3. Name it (e.g., "Gnoril Web App")
4. For Authentication Method, select **PKCE** (no secret needed)
5. Click **Create**
6. Note the **Client ID** → This is your `ZITADEL_CLIENT_ID`

### Step 5: Configure Redirect URIs

1. In your Web Application → **Redirect Settings**
2. Add all valid callback URLs:
    - `https://api-gateway-543540158764.asia-south2.run.app/auth/callback` (production)
    - `http://localhost:8085/auth/callback` (local dev)
3. Add Post-Logout Redirect URIs:
    - `https://dev-app.gnoril.com` (production)
    - `http://localhost:5173` (local dev)

### Step 6: Set Environment Variables (API Gateway)

Configure the **API Gateway** with the following variables:

| Service | Variable | Value |
|---|---|---|
| **api-gateway** | `ZITADEL_DOMAIN` | `dev-auth.gnoril.com` |
| **api-gateway** | `ZITADEL_EXTERNAL_ISSUER` | `https://dev-auth.gnoril.com` |
| **api-gateway** | `ZITADEL_ISSUER` | `https://dev-auth.gnoril.com` |
| **api-gateway** | `ZITADEL_CLIENT_ID` | _(your app ID from Step 4)_ |
| **api-gateway** | `ZITADEL_PROJECT_ID` | _(your project ID from Step 1)_ |
| **api-gateway** | `ZITADEL_KEY_JSON` | _(JSON key content from Step 3)_ |
| **api-gateway** | `ZITADEL_REDIRECT_URI` | `https://dev-api.gnoril.com/auth/callback` |
| **api-gateway** | `FRONTEND_URL` | `https://dev-app.gnoril.com` |

## 4. SMTP Configuration (Mailpit)

To test email flows (password reset, verification), connect Zitadel to Mailpit.

1.  Console > **Instance** > **Settings** > **Message Providers** > **SMTP**.
2.  **Host**: `mailpit:1025`
3.  **TLS**: Disabled.
4.  **Sender**: `noreply@gnoril.local`

Emails will arrive at [http://127.0.0.1:8025](http://127.0.0.1:8025).
