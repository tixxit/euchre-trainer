# Hosting

AWS CDK stack `EuchreTrainerSite` (us-east-1) that serves `../dist` at
https://euchre.tomswitzer.com. It is separate from the `TomSwitzerSite` stack
behind tomswitzer.com and only shares the two hosted zones with it.

- **S3**: a private bucket that only CloudFront can read (origin access control).
- **CloudFront**: HTTPS, HTTP/2+3, and AWS's managed security-headers policy.
- **CloudFront Function** ([functions/redirect.js](functions/redirect.js)):
  301-redirects `euchre.tomswitzer.net` to `euchre.tomswitzer.com`, keeping the
  path and query string.
- **ACM**: one certificate for both hostnames, validated through DNS.
- **Route 53**: A and AAAA alias records for both hostnames.

## Deploy

```bash
npm --prefix infra install   # first time only
npm run deploy               # from the project root
```

`npm run diff` in this folder shows what would change. It uses `dist/` as it
stands, so build first.

Files in `assets/` have a hash in their name and are cached for a year; old ones
are kept for pages still open on an older build. Everything else, including the
page and the service worker, is checked for a newer copy on every visit.

## Changing the address

Saved games live in the browser and belong to the hostname, so players would
start afresh at a new one.

## Removing it

`npx cdk destroy` removes everything except the S3 bucket, which is kept.
