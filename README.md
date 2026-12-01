# Webhook & JSON Workbench

Free, 100% client-side tool: **https://quietstack-labs.github.io/webhook-json-workbench/**

- Verify / compute webhook signatures: **Stripe** (`Stripe-Signature`, with timestamp tolerance), **GitHub** (`X-Hub-Signature-256`), **Shopify** (`X-Shopify-Hmac-Sha256`), **Standard Webhooks / Svix** (`webhook-signature`).
- JSON → JSON Schema (draft 2020-12) + TypeScript interfaces.
- Deterministic mock payloads + schema validation.
- cURL / fetch / Python request snippets.

Secrets and payloads never leave your browser (WebCrypto HMAC-SHA256).

> Building webhook → MCP automations? See the **[MCP Support & Quote Starter Kit ($49)](https://quietstacklabs.gumroad.com/l/mcp-support-quote-starter)**. Converting CSV/JSON/XML/YAML offline? **[Free data converter](https://quietstack-labs.github.io/data-swiss-army/)**.

## Done-for-you service

Webhook fix sprint **$99** · integration build **$199** · typed API kit + mock server **$299**.
Email **alborotv@gmail.com**. USDC (EVM): `0x9bf9be52795B16B15984Cb031bA26A8718a05737`.

## Dev

```
npm test
```

MIT © QuietStack Labs

## Technical Walkthrough

- [Verify GitHub, Stripe, Shopify, and Svix Webhook Signatures in 40 Lines of Zero-Dependency Web Crypto JS (Dev.to)](https://dev.to/quietstacklab/verify-github-stripe-shopify-and-svix-webhook-signatures-in-40-lines-of-zero-dependency-web-1g25)
