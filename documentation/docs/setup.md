# Local Development Setup

This guide explains how to set up and run the Gnoril Core Services locally using Docker Compose.

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) installed and running.
- [Git](https://git-scm.com/) installed.

## Quick Start

1.  **Clone the repository**:
    ```bash
    git clone <repository-url>
    cd gnoril-core-services
    ```

2.  **Start the services**:
    ```bash
    docker compose up -d --build
    ```

    This command will build the API Gateway and Data Layer images and start all dependencies (PostgreSQL, Zitadel, Mailpit, etc.).

3.  **Check logs** (Optional):
    ```bash
    docker compose logs -f
    ```

## Service URLs

Once the stack is up, you can access the following services:

| Service | URL | Credentials (Default) | Description |
| :--- | :--- | :--- | :--- |
| **Zitadel Console** | [`http://127.0.0.1:8084/ui/console/`](http://127.0.0.1:8084/ui/console/) | `admin@gnoril.127.0.0.1` / `Admin123!` | Identity Management |
| **API Gateway** | [`http://127.0.0.1:8085`](http://127.0.0.1:8085) | N/A | Main REST/HTTP Entrypoint |
| **Mailpit** | [`http://127.0.0.1:8025/`](http://127.0.0.1:8025/) | No Auth | Local SMTP Email Viewer |
| **pgAdmin** | [`http://127.0.0.1:5050`](http://127.0.0.1:5050) | `admin@admin.com` / `password` | Database GUI |
| **gRPC UI** | [`http://127.0.0.1:8080`](http://127.0.0.1:8080) | N/A | Data Layer gRPC Explorer |

## Zitadel Configuration

### 1. Default Login

The Zitadel instance is pre-configured with a default organization (`Gnoril`) and an admin user.

- **Username**: `admin@gnoril.127.0.0.1`
- **Password**: `Admin123!`

### 2. Configuring SMTP (Mailpit)

To ensure Zitadel can send emails (verification, password reset, etc.), you must manually configure the SMTP settings in the Console to point to the local Mailpit service.

1.  Login to the **Zitadel Console**.
2.  Navigate to **Settings** -> **Instance** (or verify you are in the default instance context).
3.  Go to the **SMTP** / **Email** / **Message Providers** section.
4.  Add/Edit the configuration with the following values:
    - **Description**: `Mailpit Local`
    - **Host And Port**: `mailpit:1025` (Note: `mailpit` is the internal Docker service name)
    - **User**: `none` (or verify if field requires input)
    - **Password**: `none` (or verify if field requires input)
    - **TLS**: **Unchecked / Disabled**
    - **Sender Address**: `noreply@gnoril.local`
    - **Sender Name**: `Gnoril`

5.  Save the configuration. All system emails will now appear in [Mailpit](http://127.0.0.1:8025/).

### 3. Production SMTP (e.g. SendGrid)

**Note:** Mailpit is for **development only**. For production environments, you should configure a real SMTP provider like SendGrid, Mailgun, or AWS SES.

Example Configuration for **SendGrid**:
- **Host And Port**: `smtp.sendgrid.net:587`
- **User**: `apikey` (This is literally the string "apikey")
- **Password**: `<Your-SendGrid-API-Key>`
- **TLS**: **Checked / Enabled**
- **Sender Address**: Must match a verified sender identity in your SendGrid dashboard (e.g., `auth@yourdomain.com`).


## Authentication Workflow

### Current State: Dev/Bypass Mode

The API Gateway is currently configured in **Dev/Bypass Mode** for local development.

-   **Reason**: Zitadel is configured with `ExternalDomain: 127.0.0.1`. Requests to Zitadel must have the `Host: 127.0.0.1` header. However, from inside the Docker container, the API Gateway must reach Zitadel via its service name (`http://zitadel:8080`). Sending requests to `zitadel:8080` typically results in a host mismatch error from Zitadel.
-   **Behavior**: The Authentication Middleware checks for a Bearer token but does **not** strictly validate it against Zitadel's introspection endpoint. Instead, it injects a mock user into the request context to allow development to proceed.

### Enabling Real Authentication

To enable true OAuth2 Token Introspection locally:

1.  Use a real domain name (e.g., `auth.gnoril.local`).
2.  Update your host machine's `/etc/hosts` to point `auth.gnoril.local` to `127.0.0.1`.
3.  Configure Zitadel's `ExternalDomain` to `auth.gnoril.local`.
4.  Update `docker-compose.yaml` so the API Gateway resolves `auth.gnoril.local` to the Zitadel container IP (using `extra_hosts` or DNS injection).
5.  Update the `ZITADEL_ISSUER` in API Gateway to `http://auth.gnoril.local:8084`.
