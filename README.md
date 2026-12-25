# NexCause

**Kubernetes deployments with an AI on-call engineer built in.**

NexCause deploys your applications to Kubernetes and watches them. When a deployment breaks, it opens an incident on its own, sends a team of AI agents to investigate the cluster, logs and metrics, and writes a root cause analysis you can question in a chat.

![NexCause RCA report: the agents identified a missing POSTGRES_PASSWORD as the root cause of a crash-looping PostgreSQL deployment, with a recommended fix and a follow-up chat](docs/images/rca-report.png)

*A real run: a PostgreSQL deployment without `POSTGRES_PASSWORD` crash-loops. About 30 seconds later NexCause has opened an incident, and the agents have traced it to the exact log line and suggested the fix.*

## How it works

1. **Deploy** an app from a container image or a Git repository, into an isolated workspace namespace.
2. **Detect.** NexCause samples every deployment's health. Unready replicas, crash loops and warning events open an incident automatically.
3. **Investigate.** A LangGraph supervisor sends specialist agents to look at Kubernetes state, container logs, metrics, traces and recent config changes. They read evidence only through read-only MCP tools.
4. **Explain.** A synthesis step writes the report: the root cause, its confidence, the supporting evidence and a recommended fix.
5. **Ask.** Follow up in the chat: "How do I fix this?", "Why does the pod keep restarting?"

## Features

- **Build and deploy from source.** Cloud Native Buildpacks build the image, and NexCause deploys it to an isolated workspace namespace. You can expose an app publicly over HTTPS through a shared Gateway.
- **Observability built in.** Every deployment's logs, metrics and traces go through OpenTelemetry to Loki, Prometheus and Tempo.
- **Automatic incident detection.** Crash loops, unready replicas and warning events open one incident per broken deployment, and RCA starts by itself.
- **Multi-agent RCA with chat.** A LangGraph supervisor sends specialist agents to investigate Kubernetes state, logs, metrics and traces. A synthesis step writes the final report, and you can ask follow-up questions about it.
- **Evidence through MCP.** The agents never touch the cluster directly. They read evidence through read-only, scoped tools on an MCP (Model Context Protocol) server.
- **Multi-tenant and secure.** OIDC login (Asgardeo), server-side sessions, CSRF protection, PostgreSQL row-level security, and tenant NetworkPolicies.

## Architecture

```mermaid
flowchart LR
    user([User]) --> gw[kgateway<br/>Gateway API]
    gw --> fe[Frontend console<br/>React + Vite]
    gw --> dm
    fe -- /api, /auth --> dm[Deployment Manager<br/>NestJS]
    dm -- builds and deploys --> k8s[(Kubernetes<br/>workspace namespaces)]
    dm -- starts RCA runs --> agent[RCA Agent<br/>Python, LangGraph]
    agent -- MCP tool calls --> mcp[MCP Server<br/>Go]
    mcp --> k8s
    mcp --> obs[(Prometheus / Loki / Tempo)]
    k8s -- OpenTelemetry --> obs
    dm --> pg[(PostgreSQL)]
    agent --> pg
    mcp --> pg
```

| Service | Language | Role |
| --- | --- | --- |
| [`frontend`](frontend/) | TypeScript, React | Web console, served by Nginx. Sends `/api` and `/auth` requests on to the Deployment Manager. |
| [`deployment-manager-service`](deployment-manager-service/) | TypeScript, NestJS, Prisma | Main API: auth, workspaces, apps, builds, deployments, incidents and RCA runs. |
| [`rca-agent-service`](rca-agent-service/) | Python, FastAPI, LangGraph | Multi-agent RCA engine (supervisor, investigators, synthesis). Stores reports and chat history. |
| [`rca-mcp-server`](rca-mcp-server/) | Go | MCP server with read-only evidence tools for Kubernetes, logs, metrics, traces and recent changes. |
| [`deployments`](deployments/) | Helm | Umbrella chart that installs the platform and its observability stack. |

## Repository layout

```text
.
├── frontend/                    # Web console
├── deployment-manager-service/  # Main API, Prisma schema, buildpack runner, docker-compose
├── rca-agent-service/           # LangGraph RCA agents
├── rca-mcp-server/              # Go MCP evidence server
├── deployments/                 # Helm umbrella chart and environment values
├── scripts/                     # Cluster prerequisite and release helper scripts
├── docs/                        # Operational documentation
└── .github/workflows/           # CI and release pipelines
```

## Run it locally

This guide runs the whole platform on your machine in a [Kind](https://kind.sigs.k8s.io/) cluster: the console, the API, the RCA agents, PostgreSQL and the observability stack. Allow about 30 minutes the first time, most of it image downloads.

### What you need

| Tool | Notes |
| --- | --- |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Give it at least **4 CPUs and 8 GB of memory** (Settings → Resources). |
| [Kind](https://kind.sigs.k8s.io/docs/user/quick-start/#installation), [kubectl](https://kubernetes.io/docs/tasks/tools/), [Helm 3](https://helm.sh/docs/intro/install/) | On macOS: `brew install kind kubectl helm` |
| A Gemini API key | Free from [Google AI Studio](https://aistudio.google.com/apikey). The agents use `gemini-3.5-flash-lite`. |
| An [Asgardeo](https://asgardeo.io/) organization | Free. NexCause uses it for login and roles; step 1 sets it up. |

### 1. Set up login in Asgardeo

NexCause is multi-tenant: each **sub-organization** in Asgardeo becomes one workspace, and users sign in to a sub-organization. You do this once.

1. **Create an application.** In the Asgardeo console, go to **Applications → New Application → Traditional Web Application**, protocol **OpenID Connect**.
   - Authorized redirect URL: `https://console.rca.local/auth/callback`
   - Allowed origin: `https://console.rca.local`
   - In the **Protocol** tab, enable the **Code**, **Refresh Token** and **Organization Switch** grants, and set the logout redirect to `https://console.rca.local`.
   - Note the **Client ID**, the **Client secret**, and the **Token** endpoint from the **Info** tab (it looks like `https://api.asgardeo.io/t/<your-org>/oauth2/token`). This is your issuer.
2. **Create the API.** Go to **Resources → API Resources → New API Resource** with identifier `https://manager.rca.local`. Add these scopes:

   ```text
   apps:read apps:create deployments:read deployments:write deployments:delete
   builds:read builds:start logs:read incidents:read incidents:manage
   rca:read rca:run rca:chat:read rca:chat:write members:manage secrets:write
   ```

   Then authorize this API for your application (application → **API Authorization**).
3. **Create roles.** In the application's **Roles** tab, create application roles and give them scopes:

   | Role | Scopes |
   | --- | --- |
   | Viewer | `apps:read deployments:read builds:read logs:read incidents:read rca:read rca:chat:read` |
   | Developer | `apps:create deployments:write builds:start incidents:manage rca:run rca:chat:write` |
   | Administrator | `deployments:delete secrets:write members:manage` |

   Roles are additive: give a user **Viewer and Developer** to read and run everything in the demo.
4. **Create a workspace.** Go to **Organizations → New Organization** (for example `demo-team`), and share the application with it (application → **Shared Access**). Inside the new organization, create a user and assign them the Viewer and Developer roles.
5. **Find your root organization ID.** It's in your root organization's settings (**Organization Info**). NexCause needs it so that root-organization accounts can't log in as a workspace.

> Root-organization accounts are deliberately rejected. Always sign in with a user of a sub-organization, using **Sign In With SSO** and the sub-organization's name.

### 2. Create the cluster

From the repository root:

```bash
kind create cluster --name rca-lab
./scripts/install-cluster-prerequisites.sh --environment kind --context kind-rca-lab
```

The second command installs the Gateway API, kgateway and cert-manager. If it times out while pulling images, run it again; it is safe to repeat.

### 3. Build the NexCause images

```bash
./scripts/build-local-images.sh rca-lab
```

This builds the four services from your checkout and loads them into the cluster. It takes a few minutes.

### 4. Add your secrets

```bash
kubectl create namespace rca-platform

kubectl -n rca-platform create secret generic rca-asgardeo \
  --from-literal=ASGARDEO_CLIENT_SECRET='<asgardeo-client-secret>' \
  --from-literal=AUTH_SESSION_ENCRYPTION_KEY="$(openssl rand -base64 32)"

kubectl -n rca-platform create secret generic rca-internal-auth \
  --from-literal=INTERNAL_SERVICE_JWT_SECRET="$(openssl rand -base64 48)"

kubectl -n rca-platform create secret generic rca-platform-agent \
  --from-literal=RCA_LLM_API_KEY='<gemini-api-key>'
```

Then create a file **outside the repository**, for example `~/nexcause-asgardeo.yaml`, with your Asgardeo details from step 1:

```yaml
deployment-manager:
  config:
    ASGARDEO_ISSUER: https://api.asgardeo.io/t/<your-org>/oauth2/token
    ASGARDEO_CLIENT_ID: <client-id>
    ASGARDEO_ROOT_ORGANIZATION_ID: <root-organization-id>
```

### 5. Install the platform

```bash
helm upgrade --install rca-platform \
  oci://ghcr.io/venumigihansa/charts/rca-platform --version 0.1.4 \
  --namespace rca-platform \
  -f deployments/values-kind.yaml \
  -f deployments/values-kind-local-images.yaml \
  -f ~/nexcause-asgardeo.yaml \
  --wait --timeout 15m
```

Check that everything is running. Every pod should be `Running`, and the migration job `Completed`:

```bash
kubectl -n rca-platform get pods
```

### 6. Open the console

Point the local hostnames at your machine (once):

```bash
echo "127.0.0.1 console.rca.local manager.rca.local" | sudo tee -a /etc/hosts
```

Forward the Gateway to port 443. Keep this terminal open while you use NexCause; it asks for your computer password because 443 is a privileged port:

```bash
sudo kubectl --kubeconfig "$HOME/.kube/config" --context kind-rca-lab \
  -n rca-platform port-forward svc/rca-gateway 443:443
```

Open **https://console.rca.local**. The browser warns about the certificate, because the Kind setup uses a self-signed one: choose **Advanced → Proceed**. Sign in with **Sign In With SSO**, enter your sub-organization's name, and log in with the user you created.

## Try the demo

The screenshot above comes from this scenario: a database that can't start because its password is missing.

1. **Apps → Create app.** Name it `orders-db`, source type **Container image**, image `postgres:17`, default port `5432`.
2. **Deploy a working copy.** On the app page, open **Create deployment**, keep the image, and put this in the environment box:

   ```text
   POSTGRES_PASSWORD=demo123
   ```

   Click **Deploy**. Within a few seconds the status turns **Running**.
3. **Deploy a broken copy.** Create another deployment the same way, but leave the environment box **empty**. PostgreSQL refuses to start without a password, so the pod crash-loops and the status turns **Failed**. Open the deployment to see the restarts, the Kubernetes events and the container logs.
4. **Watch NexCause react.** Within about 30 seconds an incident appears on the deployment page and under **Incidents**, and the RCA starts on its own.
5. **Read the analysis.** Open the incident, then **Open report and chat**. The agents report that `POSTGRES_PASSWORD` is missing, cite the log line, and recommend the fix.
6. **Ask a follow-up** in the chat, for example "How do I fix this?".

You can also start an analysis yourself at any time with **Run RCA** on a deployment page.

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| Pods stuck in `ImagePullBackOff` or `ErrImagePull` | Docker Hub or GHCR pulls inside Kind can time out. Pull the image on your machine with `docker pull <image>`, then `kind load docker-image <image> --name rca-lab`, and delete the stuck pod. |
| `helm upgrade --install` fails on the migration job | PostgreSQL wasn't ready in time on the first install. Run the same `helm upgrade --install` command again; Helm recreates the job. |
| `CreateContainerConfigError` on the deployment manager | A Secret from step 4 is missing. Check with `kubectl -n rca-platform get secrets`. |
| Asgardeo says `invalid_callback` | The redirect URL in the application must be exactly `https://console.rca.local/auth/callback`. |
| "Invalid Organization Name" at sign-in | Use the sub-organization's name exactly as it appears in Asgardeo. |
| `403: required permission is missing` | The user's role lacks a scope. Give them both **Viewer** and **Developer**, then log out (Settings → Logout) and back in. |
| RCA run fails with a model `NOT_FOUND` error | Google retired the model. Set `RCA_LLM_MODEL` under `rca-agent.config` in `deployments/values-kind.yaml` to a current Gemini model, and upgrade. |
| `https://console.rca.local` doesn't load | The `sudo kubectl port-forward` from step 6 has stopped; start it again. |

To remove everything: `kind delete cluster --name rca-lab`.

### Backend only, with Docker Compose

For API development you don't need Kubernetes. Docker Compose runs PostgreSQL, the Deployment Manager, the MCP server and the RCA agent:

```bash
cd deployment-manager-service
docker compose build
RCA_LLM_API_KEY='<your-key>' docker compose up --wait
```

The API is then on http://localhost:3000, the MCP server on http://localhost:8080 and the RCA agent on http://localhost:8081. See the [container runbook](docs/phase-1-runbook.md) for more detail.

## Testing

Each service has its own checks. CI runs all of them on every push and pull request:

```bash
# Deployment Manager
cd deployment-manager-service && npm ci && npm test

# Frontend
cd frontend && npm ci && npm run lint && npm test

# MCP Server
cd rca-mcp-server && go test ./... && go vet ./...

# Helm chart
helm dependency build deployments
helm lint deployments -f deployments/values-kind.yaml
```

The `helm dependency build` step needs the `prometheus-community`, `grafana` and `open-telemetry` Helm repositories added first. CI also runs the Prisma migrations and the row-level security integration tests against a real PostgreSQL, and builds every Docker image. See [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

## Documentation

| Document | Contents |
| --- | --- |
| [Helm chart and deployment](deployments/README.md) | Kind and EKS installation, exposing apps, tenant isolation |
| [Runtime configuration](docs/configuration.md) | Environment variables for every service |
| [Authentication and tenancy](docs/authentication-and-tenancy.md) | OIDC, sessions, secrets, row-level security |
| [Gateway operations](docs/gateway.md) | kgateway setup, ownership and troubleshooting |
| [Runtime defaults](docs/runtime-defaults.md) | Resource requests, limits and container security settings |
| [Container runbook](docs/phase-1-runbook.md) | Docker Compose workflow |
| [Release process](docs/releases.md) | Versioning, image and chart publishing |

Each service also has its own README: [frontend](frontend/README.md), [RCA agent](rca-agent-service/README.md), [MCP server](rca-mcp-server/README.md) and [observability](deployment-manager-service/k8s/observability/README.md).
