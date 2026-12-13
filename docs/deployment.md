# Azure Deployment Guide

This guide describes how to deploy the **AI-Powered Document Intelligence Platform** to Microsoft Azure using **Azure Container Registry (ACR)**, **Azure App Service (Web App for Containers)**, **Azure SQL Database**, **Azure Blob Storage**, **Azure Key Vault**, and **Application Insights**.

> [!NOTE]
> All commands below are reference instructions for provisioning and deployment; none are executed automatically by the repository.

---

## 1. Production Architecture on Azure

```text
Internet ──► client (App Service / Nginx)
         └──► gateway (App Service :5000)
                ├── auth-service (App Service :5001, VNet-integrated)
                ├── document-service (App Service :5002, VNet-integrated)
                │     ├──► Azure Blob Storage (uploads)
                │     └──► processing-service (Private App Service :8000, VNet-only)
                └── insights-service (App Service :5003, VNet-integrated)
                      └──► Azure SQL Database
```

**Security boundary:** `processing-service` should be placed inside a private VNet / App Service access restriction allowing inbound traffic **only** from `document-service`.

---

## 2. Resource Group & Container Registry

```bash
az group create --name rg-docintel-prod --location eastus

az acr create \
  --resource-group rg-docintel-prod \
  --name acrdocintelprod \
  --sku Basic \
  --admin-enabled true
```

---

## 3. Cloud Database Portability (PostgreSQL / Azure SQL)

Locally the platform defaults to SQLite (`database/docintel.db`) via parameterized queries and explicit SQL migrations (`database/migrations/`). Both SQLite and PostgreSQL are implemented out of the box behind `DbClient` (`database/src/client.ts`):

1. **PostgreSQL (`DB_PROVIDER=postgres`):**
   - Set `DB_PROVIDER=postgres`, `DATABASE_URL=postgresql://user:password@host:5432/docintel`, and `PGSSL=true` (for managed cloud PostgreSQL such as Azure Database for PostgreSQL, Neon, Supabase, or Railway).
   - `npm run db:migrate` and service startups automatically select `database/migrations_pg/*.sql` when `DB_PROVIDER=postgres` (or `DATABASE_URL` is set) and translate `?` placeholders to `$1..$N`.
   - `SqlJobQueue` automatically uses `FOR UPDATE SKIP LOCKED` on PostgreSQL so multiple `document-service` instances can poll safely.
2. **Optional Azure SQL Database (`mssql` / `tedious`):**
   - You can also provision Azure SQL Database (`az sql server create` / `az sql db create`) with firewall/VNet rules and add an `mssql` adapter implementing the same `DbClient` interface in `database/src/client.ts`.

---

## 4. Azure Blob Storage (Cloud `StorageProvider`)

`services/document-service/src/domain/storage.ts` abstracts file persistence behind `StorageProvider` (`save`, `openReadStream`, `exists`, `delete`, `getReadSasUrl`).

1. Provision a Storage Account and private container:
   ```bash
   az storage account create \
     --name stdocintelprod \
     --resource-group rg-docintel-prod \
     --location eastus \
     --sku Standard_LRS \
     --allow-blob-public-access false

   az storage container create \
     --account-name stdocintelprod \
     --name documents \
     --public-access off
   ```
2. Set `STORAGE_PROVIDER=azure`, `AZURE_STORAGE_CONNECTION_STRING`, and `AZURE_STORAGE_CONTAINER=documents` on both `document-service` and `processing-service`:
   - `document-service` uses `AzureBlobStorageProvider` (`@azure/storage-blob`) and automatically generates short-lived read-only **SAS URLs** for previews (falling back to HMAC `PreviewSigner` when using local disk).
   - `processing-service` uses `azure-storage-blob` (`open_document_file`) to stream blobs into a temporary working directory per job and delete them immediately afterward.

---

## 5. Azure Key Vault (Secrets Management)

Store all sensitive credentials in Key Vault rather than plain App Settings:

```bash
az keyvault create \
  --name kv-docintel-prod \
  --resource-group rg-docintel-prod \
  --location eastus

az keyvault secret set --vault-name kv-docintel-prod --name JwtSecret --value "<32+_CHAR_RANDOM_SECRET>"
az keyvault secret set --vault-name kv-docintel-prod --name SeedAdminPassword --value "<INITIAL_ADMIN_PASSWORD>"
az keyvault secret set --vault-name kv-docintel-prod --name SqlConnectionString --value "<AZURE_SQL_CONN_STR>"
az keyvault secret set --vault-name kv-docintel-prod --name BlobConnectionString --value "<BLOB_CONN_STR>"
```

Enable **System-Assigned Managed Identity** on each App Service and grant `Key Vault Secrets User`, then reference secrets in App Settings as:
`@Microsoft.KeyVault(VaultName=kv-docintel-prod;SecretName=JwtSecret)`.

---

## 6. Application Insights (Monitoring & Telemetry)

1. Create an Application Insights resource:
   ```bash
   az monitor app-insights component create \
     --app ai-docintel-prod \
     --location eastus \
     --resource-group rg-docintel-prod \
     --application-type web
   ```
2. Copy the `ConnectionString` into Key Vault / App Settings as `APPLICATIONINSIGHTS_CONNECTION_STRING` across all backend App Services to track request latency, failed dependencies, and `DocumentWorker` queue durations.

---

## 7. App Service Plan & Container Apps

```bash
az appservice plan create \
  --name asp-docintel-prod \
  --resource-group rg-docintel-prod \
  --is-linux \
  --sku B2
```

Create one Web App for Containers per component (`client`, `gateway`, `auth-service`, `document-service`, `insights-service`, `processing-service`), configure `WEBSITES_PORT` (`80`, `5000`, `5001`, `5002`, `5003`, `8000`), attach VNet integration, and restrict `processing-service` inbound rules to `document-service` only.

---

## 8. GitHub Actions CI/CD Configuration

`.github/workflows/ci-cd.yml` runs build & test on every push/PR to `main`. To enable automatic image publishing and App Service deployment on `main`:

### Repository Secrets
| Secret Name | Description |
| :--- | :--- |
| `ACR_LOGIN_SERVER` | e.g. `acrdocintelprod.azurecr.io` |
| `ACR_USERNAME` | ACR service principal / admin username |
| `ACR_PASSWORD` | ACR password |
| `AZURE_CREDENTIALS` | JSON output from `az ad sp create-for-rbac --sdk-auth` |

### Repository Variables
| Variable Name | Example Value |
| :--- | :--- |
| `AZURE_DEPLOY_ENABLED` | `true` (set to enable `build-and-push-images` and `deploy-azure`) |
| `VITE_API_BASE_URL` | `https://<gateway-app>.azurewebsites.net` |
| `AZURE_WEBAPP_GATEWAY` | Gateway App Service name |
| `AZURE_WEBAPP_AUTH` | Auth Service App Service name |
| `AZURE_WEBAPP_DOCUMENT` | Document Service App Service name |
| `AZURE_WEBAPP_INSIGHTS` | Insights Service App Service name |
| `AZURE_WEBAPP_PROCESSING` | Processing Service App Service name |
| `AZURE_WEBAPP_CLIENT` | Client App Service name |
