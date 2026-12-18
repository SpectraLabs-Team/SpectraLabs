# SpectraLabs Enterprise Private VPC Helm Chart

Deploy the full deterministic Rust risk/simulation engine (`spectra-api`, `spectra-worker`), Next.js Studio (`spectra-web`), and KMS/Vault-backed secrets inside an isolated client VPC or on-premises Kubernetes cluster.

```bash
helm install spectra-enterprise ./deploy/helm/spectra-enterprise \
  --namespace spectra-prod --create-namespace \
  --set sso.provider=okta \
  --set global.kmsProvider=aws-kms
```
