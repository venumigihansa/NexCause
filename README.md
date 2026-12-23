# NexCause

NexCause is a Kubernetes deployment platform with built-in, AI-assisted **root cause analysis (RCA)**.

You deploy applications through NexCause, and it collects their logs, metrics and traces. When something goes wrong, you open an incident and NexCause runs a team of LLM agents over that evidence. They report the most likely root cause, with the supporting evidence, and you can ask follow-up questions in a chat.

## Features

- **Build and deploy from source.** Cloud Native Buildpacks build the image, and NexCause deploys it to an isolated workspace namespace. You can expose an app publicly over HTTPS through a shared Gateway.
- **Observability built in.** Every deployment's logs, metrics and traces go through OpenTelemetry to Loki, Prometheus and Tempo.
- **Multi-agent RCA.** A LangGraph supervisor sends specialist agents to investigate Kubernetes state, logs, metrics and traces. A synthesis agent then writes the final report.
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

## Running locally

You can run NexCause locally in two ways:

- **Docker Compose:** quickest. Runs the backend services and PostgreSQL. Use it for API development.
- **Kind:** runs the full platform on a local Kubernetes cluster, including the console, the Gateway and the observability stack.

### Prerequisites

- Docker
- For the Kind setup: [Kind](https://kind.sigs.k8s.io/), `kubectl` and [Helm](https://helm.sh/) 3
- An LLM API key for the RCA agent (Gemini by default)

### Option 1: Docker Compose

```bash
cd deployment-manager-service
docker compose build
RCA_LLM_API_KEY='<your-key>' docker compose up --wait
```

This starts PostgreSQL, runs the database migrations, and then starts the services:

| Service | URL |
| --- | --- |
| Deployment Manager | http://localhost:3000 |
| MCP Server | http://localhost:8080 |
| RCA Agent | http://localhost:8081 |

Check that they are healthy:

```bash
curl --fail http://localhost:3000/healthz
curl --fail http://localhost:8080/healthz
curl --fail http://localhost:8081/healthz
```

To stop the services, run `docker compose down`. Add `--volumes` only if you also want to delete the local database. See the [container runbook](docs/phase-1-runbook.md) for more detail.

### Option 2: Kind (full platform)

1. Create a cluster and install the cluster prerequisites (Gateway API CRDs, kgateway, cert-manager):

   ```bash
   kind create cluster --name rca-lab
   ./scripts/install-cluster-prerequisites.sh --environment kind --context kind-rca-lab
   ```

2. Install the platform with the Kind profile. This also installs PostgreSQL, a local image registry and the observability stack:

   ```bash
   helm upgrade --install rca-platform \
     oci://ghcr.io/venumigihansa/charts/rca-platform \
     --version 0.1.4 \
     --namespace rca-platform --create-namespace \
     -f ./deployments/values-kind.yaml \
     --wait --timeout 5m
   ```

3. Give the RCA agent your LLM key:

   ```bash
   kubectl create secret generic rca-platform-agent \
     --namespace rca-platform \
     --from-literal=RCA_LLM_API_KEY='<your-key>'

   helm upgrade rca-platform \
     oci://ghcr.io/venumigihansa/charts/rca-platform \
     --version 0.1.4 \
     --namespace rca-platform \
     -f ./deployments/values-kind.yaml \
     --set rca-agent.existingSecret.name=rca-platform-agent \
     --wait
   ```

4. Reach the platform through the Gateway:

   ```bash
   kubectl port-forward -n rca-platform svc/rca-gateway 8080:80 8443:443
   curl --resolve manager.rca.local:8443:127.0.0.1 \
     --insecure https://manager.rca.local:8443/healthz
   ```

The Kind profile uses development-only credentials and a self-signed certificate for `*.rca.local`. The [Helm chart README](deployments/README.md) covers cloud-provider-kind, exposing apps, resetting the database and deploying to production on EKS.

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
