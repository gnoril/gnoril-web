# Cloudflare DNS-Only Mode Migration Guide

## Overview

This document guides you through switching Cloudflare DNS records from proxied (orange cloud) to DNS-only (grey cloud) mode to resolve SSL certificate conflicts with Cloud Run.

## Why DNS-Only Mode?

When using Cloud Run with custom domain mappings:
- Cloud Run automatically provisions Google-managed SSL certificates
- Cloudflare's proxy (orange cloud) also handles SSL termination
- This creates certificate conflicts causing intermittent 525/526 errors

**Solution**: Disable Cloudflare proxy (grey cloud) and let Cloud Run handle SSL directly.

## Domains to Update

| Domain | Current | Target |
|--------|---------|--------|
| api.gnoril.com | Proxied (orange) | DNS-only (grey) |
| app.gnoril.com | Proxied (orange) | DNS-only (grey) |
| auth.gnoril.com | Proxied (orange) | DNS-only (grey) |
| gnoril.com | Proxied (orange) | DNS-only (grey) |
| www.gnoril.com | Proxied (orange) | DNS-only (grey) |

## Migration Steps

### Step 1: Verify Cloud Run Domain Mappings

Before changing DNS, ensure domain mappings are configured in Cloud Run:

```bash
gcloud run domain-mappings list --region=asia-south2
```

Expected output should show all your custom domains mapped.

### Step 2: Disable Cloudflare Proxy (Grey Cloud)

**Option A: Via Cloudflare Dashboard**

1. Log into Cloudflare Dashboard
2. Select your domain (gnoril.com)
3. Go to DNS > Records
4. For each record (api, app, auth, www):
   - Click the orange cloud icon to disable proxy
   - Icon turns grey (DNS-only)
5. Click "Save"

**Option B: Via Cloudflare API**

```bash
# Example: Disable proxy for api.gnoril.com
curl -X PATCH "https://api.cloudflare.com/client/v4/zones/<ZONE_ID>/dns_records/<RECORD_ID>" \
  -H "Authorization: Bearer <API_TOKEN>" \
  -H "Content-Type: application/json" \
  --data '{"proxied":false}'
```

### Step 3: Wait for DNS Propagation

```bash
# Check DNS resolution
dig +short api.gnoril.com
# Should return Google Cloud Run IP (not Cloudflare)

# Check SSL certificate
curl -sI https://api.gnoril.com | grep SSL
# Should show Google/GTS certificate issuer
```

### Step 4: Verify SSL Certificates

Google-managed certificates may take 15-30 minutes to provision:

```bash
# Check certificate status
gcloud compute ssl-certificates list --filter="api.gnoril.com"

# Or check via openssl
openssl s_client -connect api.gnoril.com:443 -servername api.gnoril.com 2>/dev/null | grep issuer
```

## Rollback Procedure

If services become inaccessible after DNS-only migration:

### Quick Rollback (Enable Proxy Again)

1. Go to Cloudflare Dashboard > DNS > Records
2. Re-enable proxy (click grey cloud → turns orange)
3. Wait 1-2 minutes for propagation
4. Test access: `curl -sI https://api.gnoril.com`

### Rollback via API

```bash
curl -X PATCH "https://api.cloudflare.com/client/v4/zones/<ZONE_ID>/dns_records/<RECORD_ID>" \
  -H "Authorization: Bearer <API_TOKEN>" \
  -H "Content-Type: application/json" \
  --data '{"proxied":true}'
```

## Verification Checklist

After migration, verify:

- [ ] All Cloudflare proxies disabled (grey clouds)
- [ ] DNS resolves to Google IPs: `dig +short api.gnoril.com`
- [ ] SSL certificates from Google: `curl -sI https://api.gnoril.com | grep -i ssl`
- [ ] All services respond:
  - `curl https://api.gnoril.com/health`
  - `curl https://app.gnoril.com/`
  - `curl https://auth.gnoril.com/.well-known/ory/webauthn.js`

## Troubleshooting

### "Too many redirects" after disabling proxy

This typically means your application redirects HTTP→HTTPS, and Cloudflare was handling SSL termination.

**Fix**: Ensure your Cloud Run service handles redirects properly via the `ingress` setting.

### Certificate errors persist

Google certificates can take up to 30 minutes to provision:

```bash
# Force certificate check
gcloud compute ssl-certificates describe <certificate-name> --global
```

If status is `PROVISIONING`, wait longer. If `FAILED`, you may need to:
1. Delete and recreate the domain mapping
2. Or use a different certificate management approach

## Post-Migration Considerations

1. **Analytics**: Cloudflare analytics will no longer show traffic for these records
2. **WAF**: Cloudflare WAF rules won't apply to these records
3. **Cache**: Static assets won't be cached by Cloudflare
4. **DDoS**: Cloudflare DDoS protection won't apply

If you need these features, consider:
- Using Cloud Load Balancer with Cloud Armor instead
- Keeping Cloudflare as DNS-only and adding WAF at Google level

## Related Resources

- [Cloudflare DNS Records](https://developers.cloudflare.com/dns/manage-dns-records/)
- [Cloud Run Custom Domains](https://cloud.google.com/run/docs/custom-domains)
- [Google Managed SSL Certificates](https://cloud.google.com/load-balancing/docs/ssl-certificates/google-managed)
