import { useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  Activity,
  AlertTriangle,
  ExternalLink,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  RotateCw,
  Send,
  Sparkles,
  Square,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import {
  createAppSchema,
  createDeploymentSchema,
  parseKeyValueText,
  type CreateAppFormValues,
  type CreateAppInput,
  type CreateDeploymentFormValues,
  type CreateDeploymentInput,
} from "../lib/forms";
import { humanize, timeAgo } from "../lib/format";
import type {
  AppRecord,
  AuthMe,
  BuildRecord,
  DeploymentEvent,
  DeploymentPod,
  DeploymentRecord,
  RcaRunRecord,
} from "../lib/types";
import {
  ActionMenu,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Markdown,
  MetricCard,
  PageHeader,
  PermissionGate,
  StatusBadge,
} from "./components";

type OutletAuth = { auth?: AuthMe };

function useAuth() {
  return useOutletContext<OutletAuth>().auth;
}

export function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center px-5">
      <section className="panel w-full max-w-md p-8 text-center violet-glow">
        <div className="mx-auto mb-6 grid h-14 w-14 place-items-center rounded-xl bg-violet-500/15 text-violet-200">
          <Activity className="h-7 w-7" />
        </div>
        <h1 className="text-3xl font-semibold text-white">NexCause</h1>
        <p className="mt-3 text-sm text-slate-400">
          Deploy workloads, watch telemetry, and run RCA from one Kubernetes
          control plane.
        </p>
        <a className="btn btn-primary mt-8 w-full" href="/auth/login">
          Sign in with Asgardeo
        </a>
      </section>
    </main>
  );
}

export function DashboardPage() {
  const apps = useQuery({ queryKey: ["apps"], queryFn: api.apps.list });
  const incidents = useQuery({
    queryKey: ["incidents", "open"],
    queryFn: () => api.incidents.list("open"),
  });

  if (apps.isLoading || incidents.isLoading) return <LoadingSkeleton />;
  if (apps.error) return <ErrorState message={apps.error.message} />;

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Operational command center"
        description="A compact view of apps, incidents, and RCA activity across the active workspace."
        actions={
          <Link className="btn btn-primary" to="/apps/new">
            <Plus className="h-4 w-4" />
            New app
          </Link>
        }
      />
      <div className="grid gap-4 md:grid-cols-4">
        <MetricCard label="Apps" value={apps.data?.length ?? 0} />
        <MetricCard label="Open incidents" value={incidents.data?.length ?? 0} />
        <MetricCard label="Telemetry" value="Live" caption="Prometheus/Loki/Tempo" />
        <MetricCard label="RCA agent" value="Ready" caption="MCP-backed workflows" />
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
            Recent apps
          </h2>
          {apps.data?.length ? (
            <DataTable
              rows={apps.data.slice(0, 6)}
              getHref={(app) => `/apps/${app.id}`}
              columns={[
                { key: "name", header: "App", render: (app) => app.displayName },
                { key: "source", header: "Source", render: (app) => app.sourceType },
                {
                  key: "target",
                  header: "Target",
                  render: (app) => app.repoUrl ?? app.image ?? "not configured",
                },
              ]}
            />
          ) : (
            <EmptyState
              title="No apps yet"
              description="Create the first app and NexCause will give you builds, deployments, telemetry, and RCA from there."
              action={
                <Link className="btn btn-primary" to="/apps/new">
                  Create app
                </Link>
              }
            />
          )}
        </section>
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
            Open incidents
          </h2>
          <div className="grid gap-3">
            {incidents.data?.length ? (
              incidents.data.slice(0, 5).map((incident) => (
                <Link
                  className="panel flex items-start justify-between gap-3 p-4 hover:border-violet-300/35"
                  key={incident.id}
                  to={`/incidents/${incident.id}`}
                >
                  <div>
                    <StatusBadge status={incident.severity} />
                    <div className="mt-2 font-medium text-white">{incident.title}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {timeAgo(incident.openedAt)}
                    </div>
                  </div>
                </Link>
              ))
            ) : (
              <div className="panel p-5 text-sm text-slate-400">
                No open incidents. Quiet clusters are underrated.
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}

export function AppsPage() {
  const auth = useAuth();
  const apps = useQuery({ queryKey: ["apps"], queryFn: api.apps.list });
  if (apps.isLoading) return <LoadingSkeleton />;
  if (apps.error) return <ErrorState message={apps.error.message} />;

  return (
    <>
      <PageHeader
        title="Apps"
        description="Each app owns builds, deployments, telemetry, incidents, and RCA runs."
        actions={
          <PermissionGate permissions={auth?.permissions ?? []} require="apps:create">
            <Link className="btn btn-primary" to="/apps/new">
              <Plus className="h-4 w-4" />
              Create app
            </Link>
          </PermissionGate>
        }
      />
      {apps.data?.length ? (
        <DataTable
          rows={apps.data}
          getHref={(app) => `/apps/${app.id}`}
          columns={[
            { key: "name", header: "Name", render: (app) => app.displayName },
            { key: "slug", header: "Slug", render: (app) => app.name },
            { key: "source", header: "Source", render: (app) => app.sourceType },
            { key: "port", header: "Port", render: (app) => app.defaultPort ?? "none" },
            {
              key: "target",
              header: "Repository/Image",
              render: (app) => app.repoUrl ?? app.image ?? "not configured",
            },
          ]}
        />
      ) : (
        <EmptyState
          title="No apps"
          description="Create a git-backed or image-backed app to start deploying workloads."
        />
      )}
    </>
  );
}

export function CreateAppPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useForm<CreateAppFormValues, unknown, CreateAppInput>({
    resolver: zodResolver(createAppSchema),
    defaultValues: {
      sourceType: "image",
      branch: "main",
      buildContext: ".",
      dockerfilePath: "Dockerfile",
    },
  });
  const sourceType = form.watch("sourceType");
  const create = useMutation({
    mutationFn: (input: CreateAppInput) => {
      const body = {
        ...input,
        repoUrl: input.repoUrl || undefined,
        defaultPort: input.defaultPort || undefined,
      };
      return api.apps.create(body);
    },
    onSuccess: async (app) => {
      await queryClient.invalidateQueries({ queryKey: ["apps"] });
      navigate(`/apps/${app.id}`);
    },
  });

  return (
    <>
      <PageHeader title="Create app" description="Define the source NexCause will build or deploy." />
      <form
        className="panel grid max-w-3xl gap-5 p-5"
        onSubmit={form.handleSubmit((values) => create.mutate(values))}
      >
        <Field label="Name" error={form.formState.errors.name?.message}>
          <input className="field" {...form.register("name")} placeholder="orders-api" />
        </Field>
        <Field label="Display name" error={form.formState.errors.displayName?.message}>
          <input className="field" {...form.register("displayName")} placeholder="Orders API" />
        </Field>
        <Field label="Source type">
          <select className="field" {...form.register("sourceType")}>
            <option value="image">Container image</option>
            <option value="git">Git repository</option>
          </select>
        </Field>
        {sourceType === "image" ? (
          <Field label="Image">
            <input className="field" {...form.register("image")} placeholder="nginx:1.27" />
          </Field>
        ) : (
          <>
            <Field label="Repository URL">
              <input
                className="field"
                {...form.register("repoUrl")}
                placeholder="https://github.com/org/repo"
              />
            </Field>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Branch">
                <input className="field" {...form.register("branch")} />
              </Field>
              <Field label="Build context">
                <input className="field" {...form.register("buildContext")} />
              </Field>
              <Field label="Dockerfile">
                <input className="field" {...form.register("dockerfilePath")} />
              </Field>
            </div>
          </>
        )}
        <Field label="Default port">
          <input className="field" type="number" {...form.register("defaultPort")} />
        </Field>
        {create.error ? <ErrorState message={create.error.message} /> : null}
        <button className="btn btn-primary justify-self-start" disabled={create.isPending}>
          Create app
        </button>
      </form>
    </>
  );
}

export function AppDetailPage() {
  const { appId = "" } = useParams();
  const auth = useAuth();
  const app = useQuery({ queryKey: ["apps", appId], queryFn: () => api.apps.get(appId) });
  const builds = useQuery({
    queryKey: ["apps", appId, "builds"],
    queryFn: () => api.builds.list(appId),
  });
  const deployments = useQuery({
    queryKey: ["apps", appId, "deployments"],
    queryFn: () => api.deployments.list(appId),
  });
  const startBuild = useMutation({
    mutationFn: () => api.builds.create(appId, {}),
  });

  if (app.isLoading) return <LoadingSkeleton />;
  if (app.error) return <ErrorState message={app.error.message} />;
  if (!app.data) return null;

  return (
    <>
      <PageHeader
        eyebrow={app.data.sourceType}
        title={app.data.displayName}
        description={app.data.repoUrl ?? app.data.image ?? "No source configured"}
        actions={
          <>
            {app.data.sourceType === "git" ? (
              <PermissionGate permissions={auth?.permissions ?? []} require="builds:start">
                <button className="btn" onClick={() => startBuild.mutate()}>
                  <Play className="h-4 w-4" />
                  Start build
                </button>
              </PermissionGate>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard label="Default port" value={app.data.defaultPort ?? "none"} />
        <MetricCard label="Builds" value={builds.data?.length ?? 0} />
        <MetricCard label="Deployments" value={deployments.data?.length ?? 0} />
      </div>
      <div className={app.data.sourceType === "git" ? "mt-6 grid gap-6 xl:grid-cols-2" : "mt-6 grid gap-6"}>
        {app.data.sourceType === "git" ? (
          <ResourceSection title="Builds">
            <BuildsTable appId={appId} builds={builds.data ?? []} />
          </ResourceSection>
        ) : null}
        <ResourceSection
          title="Deployments"
          action={
            <CreateDeploymentPanel
              app={app.data}
              builds={builds.data ?? []}
              permissions={auth?.permissions ?? []}
            />
          }
        >
          <DeploymentsTable appId={appId} deployments={deployments.data ?? []} />
        </ResourceSection>
      </div>
    </>
  );
}

export function BuildDetailPage() {
  const { appId = "", buildId = "" } = useParams();
  const build = useQuery({
    queryKey: ["builds", buildId],
    queryFn: () => api.builds.get(buildId),
    refetchInterval: (query) =>
      ["pending", "running"].includes(String(query.state.data?.status)) ? 5000 : false,
  });
  const logs = useQuery({
    queryKey: ["builds", buildId, "logs"],
    queryFn: () => api.builds.logs(buildId),
  });

  if (build.isLoading) return <LoadingSkeleton />;
  if (build.error) return <ErrorState message={build.error.message} />;
  if (!build.data) return null;

  return (
    <>
      <PageHeader
        title={`Build ${build.data.id.slice(0, 8)}`}
        description={`${build.data.strategy} build for branch ${build.data.branch ?? "unknown"}`}
        actions={<Link className="btn" to={`/apps/${appId}`}>Back to app</Link>}
      />
      <div className="grid gap-4 md:grid-cols-4">
        <MetricCard label="Status" value={<StatusBadge status={build.data.status} />} />
        <MetricCard label="Image" value={<SmallCode value={build.data.image ?? "pending"} />} />
        <MetricCard label="Context" value={build.data.buildContext ?? "."} />
        <MetricCard label="Updated" value={timeAgo(build.data.updatedAt)} />
      </div>
      <section className="mt-6 panel p-4">
        <h2 className="mb-3 font-semibold text-white">Build logs</h2>
        <LogBlock entries={logs.data?.map((item) => `${item.podName}\n${item.logs}`) ?? []} />
      </section>
    </>
  );
}

export function DeploymentDetailPage() {
  const { appId = "", deploymentId = "" } = useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const auth = useAuth();
  const permissions = auth?.permissions ?? [];
  const deployments = useQuery({
    queryKey: ["apps", appId, "deployments"],
    queryFn: () => api.deployments.list(appId),
  });
  const deployment = deployments.data?.find((item) => item.id === deploymentId);
  const active = Boolean(deployment) && deployment?.status !== "deleted";
  const live = useQuery({
    queryKey: ["deployments", deploymentId, "status"],
    queryFn: () => api.deployments.status(deploymentId),
    refetchInterval: 5000,
    enabled: active,
  });
  const pods = useQuery({
    queryKey: ["deployments", deploymentId, "pods"],
    queryFn: () => api.deployments.pods(deploymentId),
    refetchInterval: 5000,
    enabled: active,
  });
  const events = useQuery({
    queryKey: ["deployments", deploymentId, "events"],
    queryFn: () => api.deployments.events(deploymentId),
    refetchInterval: 10000,
    enabled: active,
  });
  const logs = useQuery({
    queryKey: ["deployments", deploymentId, "logs"],
    queryFn: () => api.deployments.logs(deploymentId),
    refetchInterval: 10000,
    enabled: active && permissions.includes("logs:read"),
  });
  const incidents = useQuery({
    queryKey: ["incidents", "open"],
    queryFn: () => api.incidents.list("open"),
    refetchInterval: 10000,
  });
  const mutate = useMutation({
    mutationFn: (action: "restart" | "stop" | "start" | "delete") => {
      if (action === "restart") return api.deployments.restart(deploymentId);
      if (action === "stop") return api.deployments.stop(deploymentId);
      if (action === "start") return api.deployments.start(deploymentId);
      return api.deployments.delete(deploymentId);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["apps", appId, "deployments"] });
      void queryClient.invalidateQueries({ queryKey: ["deployments", deploymentId] });
    },
  });
  const startRca = useMutation({
    mutationFn: () => api.rca.startForDeployment(deploymentId),
    onSuccess: (run) => navigate(`/rca-runs/${run.id}`),
  });

  if (deployments.isLoading) return <LoadingSkeleton />;
  if (deployments.error) return <ErrorState message={deployments.error.message} />;
  if (!deployment) {
    return <ErrorState message="Deployment was not found for this app." />;
  }

  const status = live.data?.status ?? deployment.status;
  const restarts = (pods.data ?? []).reduce(
    (total, pod) => total + pod.containers.reduce((sum, container) => sum + container.restartCount, 0),
    0,
  );
  const openIncidents = (incidents.data ?? []).filter((incident) => incident.deploymentId === deploymentId);
  const logEntries = (logs.data ?? [])
    .filter((item) => item.logs.trim())
    .map((item) => `# ${item.podName}\n${item.logs.trim()}`);

  return (
    <>
      <PageHeader
        eyebrow={deployment.namespace}
        title={deployment.kubernetesDeployment}
        description={deployment.image}
        actions={
          <>
            <PermissionGate permissions={permissions} require="rca:run">
              <button
                className="btn btn-primary"
                disabled={startRca.isPending}
                onClick={() => startRca.mutate()}
              >
                {startRca.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {startRca.isPending ? "Starting RCA" : "Run RCA"}
              </button>
            </PermissionGate>
            <Link className="btn" to={`/apps/${appId}/deployments/${deploymentId}/telemetry`}>
              <Activity className="h-4 w-4" />
              Telemetry
            </Link>
            <PermissionGate permissions={permissions} require="deployments:write">
              <button className="btn" onClick={() => mutate.mutate("restart")}>
                <RotateCw className="h-4 w-4" />
                Restart
              </button>
              <button
                className="btn"
                onClick={() => mutate.mutate(deployment.status === "stopped" ? "start" : "stop")}
              >
                <Square className="h-4 w-4" />
                {deployment.status === "stopped" ? "Start" : "Stop"}
              </button>
              <ActionMenu
                items={[
                  {
                    label: "Delete deployment",
                    danger: true,
                    onSelect: () => mutate.mutate("delete"),
                  },
                ]}
              />
            </PermissionGate>
          </>
        }
      />
      {startRca.error ? <ErrorState message={startRca.error.message} /> : null}
      {openIncidents.map((incident) => (
        <Link
          key={incident.id}
          to={`/incidents/${incident.id}`}
          className="panel mb-4 flex items-center justify-between gap-3 border-amber-400/30 p-4 hover:border-amber-300/60"
        >
          <div className="flex min-w-0 items-center gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <div className="font-medium text-white">{incident.title}</div>
              <div className="truncate text-sm text-slate-400">{incident.summary}</div>
            </div>
          </div>
          <span className="shrink-0 text-sm text-violet-200">View incident</span>
        </Link>
      ))}
      <div className="grid gap-4 md:grid-cols-4">
        <MetricCard label="Status" value={<StatusBadge status={status} />} />
        <MetricCard
          label="Ready"
          value={`${live.data?.readyReplicas ?? 0}/${live.data?.desiredReplicas ?? deployment.replicas}`}
        />
        <MetricCard label="Restarts" value={restarts} />
        <MetricCard
          label="Exposure"
          value={
            deployment.publicUrl || deployment.publicHostname ? (
              <a
                className="inline-flex items-center gap-1 text-sm text-violet-200"
                href={deployment.publicUrl ?? `https://${deployment.publicHostname}`}
              >
                Open <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              `internal :${deployment.port}`
            )
          }
        />
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <section className="panel min-w-0 p-4">
          <h2 className="mb-3 font-semibold text-white">Pods</h2>
          <PodList pods={pods.data ?? []} />
        </section>
        <section className="panel min-w-0 p-4">
          <h2 className="mb-3 font-semibold text-white">Kubernetes events</h2>
          <EventList events={events.data ?? []} />
        </section>
      </div>
      <section className="panel mt-5 min-w-0 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold text-white">Container logs</h2>
          <span className="text-xs text-slate-500">Live from Kubernetes, refreshes every 10s</span>
        </div>
        {permissions.includes("logs:read") ? (
          <LogBlock entries={logEntries} />
        ) : (
          <p className="text-sm text-slate-500">The logs:read permission is required to view logs.</p>
        )}
      </section>
    </>
  );
}

function PodList({ pods }: { pods: DeploymentPod[] }) {
  if (!pods.length) {
    return <p className="text-sm text-slate-500">No pods are running for this deployment.</p>;
  }
  return (
    <div className="grid gap-3">
      {pods.map((pod) =>
        pod.containers.map((container) => {
          const waiting = container.state?.waiting;
          const lastTerminated = container.lastState?.terminated;
          const state = waiting?.reason ?? (container.state?.running ? "Running" : pod.phase ?? "Unknown");
          return (
            <div key={`${pod.name}-${container.name}`} className="panel-soft grid gap-2 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SmallCode value={pod.name} />
                <StatusBadge status={container.ready ? "running" : waiting ? "failed" : "pending"} />
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-400">
                <span>State: <span className="text-slate-200">{state}</span></span>
                <span>Restarts: <span className="text-slate-200">{container.restartCount}</span></span>
                {lastTerminated ? (
                  <span>
                    Last exit: <span className="text-slate-200">{lastTerminated.reason ?? "terminated"} (code {lastTerminated.exitCode ?? "?"})</span>
                  </span>
                ) : null}
              </div>
              {waiting?.message ? <p className="text-xs text-slate-500">{waiting.message}</p> : null}
            </div>
          );
        }),
      )}
    </div>
  );
}

function EventList({ events }: { events: DeploymentEvent[] }) {
  if (!events.length) {
    return <p className="text-sm text-slate-500">No recent Kubernetes events.</p>;
  }
  const recent = [...events]
    .sort((a, b) => eventTime(b).localeCompare(eventTime(a)))
    .slice(0, 12);
  return (
    <div className="grid max-h-96 gap-2 overflow-y-auto pr-1">
      {recent.map((event, index) => (
        <div key={event.name ?? index} className="panel-soft grid gap-1 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={event.type === "Warning" ? "warning" : "normal"} />
            <span className="font-medium text-slate-200">{event.reason}</span>
            {event.count && event.count > 1 ? <span className="text-xs text-slate-500">x{event.count}</span> : null}
            <span className="ml-auto text-xs text-slate-500">{timeAgo(eventTime(event))}</span>
          </div>
          <p className="break-words text-slate-400">{event.message}</p>
        </div>
      ))}
    </div>
  );
}

function eventTime(event: DeploymentEvent): string {
  return event.lastTimestamp ?? event.eventTime ?? event.firstTimestamp ?? "";
}

export function TelemetryPage() {
  const { appId = "", deploymentId = "" } = useParams();
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [logLevel, setLogLevel] = useState<string | undefined>();
  const overview = useQuery({
    queryKey: ["telemetry", appId, deploymentId, "overview"],
    queryFn: () => api.telemetry.overview(appId, deploymentId),
  });
  const metrics = useQuery({
    queryKey: ["telemetry", appId, deploymentId, "metrics", windowMinutes],
    queryFn: () => api.telemetry.metrics(appId, deploymentId, windowMinutes),
  });
  const logs = useQuery({
    queryKey: ["telemetry", appId, deploymentId, "logs", windowMinutes, logLevel],
    queryFn: () => api.telemetry.logs(appId, deploymentId, windowMinutes, logLevel),
  });
  const podLogs = useQuery({
    queryKey: ["deployments", deploymentId, "logs"],
    queryFn: () => api.deployments.logs(deploymentId),
    enabled: logs.isSuccess && !logs.data?.logs?.length,
  });
  const traces = useQuery({
    queryKey: ["telemetry", appId, deploymentId, "traces", windowMinutes],
    queryFn: () => api.telemetry.traces(appId, deploymentId, windowMinutes),
  });
  const kubernetes = useQuery({
    queryKey: ["telemetry", appId, deploymentId, "kubernetes", windowMinutes],
    queryFn: () => api.telemetry.kubernetes(appId, deploymentId, windowMinutes),
  });
  return (
    <>
      <PageHeader
        eyebrow="Telemetry"
        title="Deployment observability"
        description="Metrics, logs, traces, Kubernetes status, and stored health samples scoped to one deployment."
        actions={
          <div className="flex gap-2">
            {[30, 60, 360].map((minutes) => (
              <button
                className={minutes === windowMinutes ? "btn btn-primary" : "btn"}
                key={minutes}
                onClick={() => setWindowMinutes(minutes)}
              >
                {minutes === 360 ? "6h" : `${minutes}m`}
              </button>
            ))}
          </div>
        }
      />
      <div className="grid gap-4 md:grid-cols-4">
        {Object.entries(overview.data?.sourceStatus ?? {}).map(([source, status]) => (
          <MetricCard key={source} label={source} value={<StatusBadge status={status} />} />
        ))}
      </div>
      <div className="mt-6 grid gap-6">
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {METRIC_PANELS.map((panel) => (
            <MetricChart
              key={panel.name}
              panel={panel}
              series={metrics.data?.series?.find((item) => item.name === panel.name)}
              loading={metrics.isLoading}
            />
          ))}
        </section>
        <section className="panel p-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-white">Logs</h2>
            <select className="field max-w-40" value={logLevel ?? ""} onChange={(event) => setLogLevel(event.target.value || undefined)}>
              <option value="">All levels</option>
              <option value="error">Errors</option>
              <option value="warning">Warnings</option>
              <option value="info">Info</option>
            </select>
          </div>
          {logs.data?.logs?.length ? (
            <LogBlock entries={logs.data.logs.map((row) => `${row.timestamp} ${row.podName} ${row.level} ${row.line}`)} />
          ) : (
            <>
              <p className="mb-2 text-xs text-slate-500">
                Nothing in the log backend for this window, so these are the pods' logs read straight from Kubernetes.
              </p>
              <LogBlock
                entries={(podLogs.data ?? [])
                  .filter((item) => item.logs.trim())
                  .map((item) => `# ${item.podName}\n${item.logs.trim()}`)}
              />
            </>
          )}
        </section>
        <section className="grid gap-6 xl:grid-cols-2">
          <div className="panel min-w-0 p-4">
            <h2 className="mb-3 font-semibold text-white">Traces</h2>
            <DataTable
              rows={traces.data?.traces ?? []}
              columns={[
                { key: "trace", header: "Trace", render: (trace) => <SmallCode value={trace.traceId} /> },
                { key: "operation", header: "Operation", render: (trace) => trace.rootOperation ?? "unknown" },
                { key: "duration", header: "Duration", render: (trace) => trace.durationMs ? `${Math.round(trace.durationMs)}ms` : "n/a" },
              ]}
            />
          </div>
          <div className="panel min-w-0 p-4">
            <h2 className="mb-3 font-semibold text-white">Kubernetes</h2>
            <pre className="max-h-96 overflow-auto rounded-lg bg-black/40 p-3 text-xs text-slate-300">
              {JSON.stringify(kubernetes.data ?? {}, null, 2)}
            </pre>
          </div>
        </section>
      </div>
    </>
  );
}

type MetricPanel = {
  name: string;
  title: string;
  empty: string;
  format: (value: number) => string;
};

const METRIC_PANELS: MetricPanel[] = [
  {
    name: "cpu_usage_seconds_rate",
    title: "CPU (cores)",
    empty: "No CPU samples. The container may not be running, for example while it waits in crash back-off.",
    format: (value) => (value < 0.01 ? `${(value * 1000).toFixed(1)}m` : value.toFixed(2)),
  },
  {
    name: "memory_working_set_bytes",
    title: "Memory",
    empty: "No memory samples. The container may not be running.",
    format: formatBytes,
  },
  {
    name: "container_restarts_total",
    title: "Container restarts",
    empty: "No restart data yet.",
    format: (value) => String(Math.round(value)),
  },
  {
    name: "http_5xx_rate",
    title: "HTTP 5xx per second",
    empty: "No HTTP metrics. The app does not export OpenTelemetry HTTP metrics.",
    format: (value) => value.toFixed(2),
  },
  {
    name: "http_duration_p95_seconds",
    title: "HTTP p95 latency",
    empty: "No HTTP metrics. The app does not export OpenTelemetry HTTP metrics.",
    format: (value) => `${Math.round(value * 1000)} ms`,
  },
];

function formatBytes(value: number): string {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(1)} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`;
  if (value >= 1024) return `${(value / 1024).toFixed(0)} KiB`;
  return `${Math.round(value)} B`;
}

function MetricChart({
  panel,
  series,
  loading,
}: {
  panel: MetricPanel;
  series?: { values: Array<{ timestamp: string; value: number }> };
  loading: boolean;
}) {
  const points = (series?.values ?? []).map((point) => ({
    time: new Date(point.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    value: point.value,
  }));
  const latest = points.at(-1)?.value;
  const gradientId = `metric-${panel.name}`;
  return (
    <div className="panel min-w-0 p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">{panel.title}</h2>
        {latest !== undefined ? (
          <span className="text-lg font-semibold text-violet-100">{panel.format(latest)}</span>
        ) : null}
      </div>
      {points.length ? (
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ left: 0, right: 4, top: 4, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="5%" stopColor="#a78bfa" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="#a78bfa" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(148,163,184,.1)" vertical={false} />
              <XAxis dataKey="time" stroke="#64748b" fontSize={11} minTickGap={40} />
              <YAxis stroke="#64748b" fontSize={11} width={56} tickFormatter={(value: number) => panel.format(value)} />
              <Tooltip
                contentStyle={{ background: "#11111a", border: "1px solid rgba(255,255,255,.12)" }}
                formatter={(value) => [panel.format(Number(value)), panel.title]}
              />
              <Area type="monotone" dataKey="value" stroke="#a78bfa" fill={`url(#${gradientId})`} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="grid h-40 place-items-center px-4 text-center text-sm text-slate-500">
          {loading ? "Loading" : panel.empty}
        </p>
      )}
    </div>
  );
}

export function IncidentsPage() {
  const [status, setStatus] = useState("open");
  const incidents = useQuery({
    queryKey: ["incidents", status],
    queryFn: () => api.incidents.list(status),
  });
  if (incidents.isLoading) return <LoadingSkeleton />;
  if (incidents.error) return <ErrorState message={incidents.error.message} />;
  return (
    <>
      <PageHeader
        title="Incidents"
        description="Automatic and manual incidents that can feed RCA runs."
        actions={
          <select className="field max-w-40" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
          </select>
        }
      />
      <DataTable
        rows={incidents.data ?? []}
        getHref={(incident) => `/incidents/${incident.id}`}
        columns={[
          { key: "severity", header: "Severity", render: (incident) => <StatusBadge status={incident.severity} /> },
          { key: "title", header: "Title", render: (incident) => incident.title },
          { key: "source", header: "Source", render: (incident) => incident.source },
          { key: "opened", header: "Opened", render: (incident) => timeAgo(incident.openedAt) },
        ]}
      />
    </>
  );
}

export function IncidentDetailPage() {
  const { incidentId = "" } = useParams();
  const navigate = useNavigate();
  const auth = useAuth();
  const incident = useQuery({
    queryKey: ["incidents", incidentId],
    queryFn: () => api.incidents.get(incidentId),
    refetchInterval: 5000,
  });
  const startRca = useMutation({
    mutationFn: () => api.rca.startForIncident(incidentId),
    onSuccess: (run) => navigate(`/rca-runs/${run.id}`),
  });
  if (incident.isLoading) return <LoadingSkeleton />;
  if (incident.error) return <ErrorState message={incident.error.message} />;
  if (!incident.data) return null;
  const data = incident.data;
  const runs = (data.rcaRuns ?? []) as RcaRunRecord[];
  const latest = runs[0];
  return (
    <>
      <PageHeader
        eyebrow={`${data.source} incident`}
        title={data.title}
        description={data.summary ?? "No summary provided"}
        actions={
          <PermissionGate permissions={auth?.permissions ?? []} require="rca:run">
            <button className="btn btn-primary" disabled={startRca.isPending} onClick={() => startRca.mutate()}>
              {startRca.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {runs.length ? "Run RCA again" : "Run RCA"}
            </button>
          </PermissionGate>
        }
      />
      {startRca.error ? <ErrorState message={startRca.error.message} /> : null}
      <div className="grid gap-4 md:grid-cols-4">
        <MetricCard label="Severity" value={<StatusBadge status={data.severity} />} />
        <MetricCard label="Status" value={<StatusBadge status={data.status} />} />
        <MetricCard label="Opened" value={timeAgo(data.openedAt)} />
        <MetricCard label="RCA runs" value={runs.length} />
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="panel min-w-0 p-5">
          <h2 className="font-semibold text-white">Latest analysis</h2>
          {!latest ? (
            <p className="mt-3 text-sm text-slate-500">No RCA has run for this incident yet.</p>
          ) : (
            <div className="mt-3 grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={latest.status} />
                {latest.result?.rootCause?.confidence ? (
                  <span className="text-xs text-slate-500">confidence {latest.result.rootCause.confidence}</span>
                ) : null}
              </div>
              {latest.result ? (
                <>
                  <h3 className="text-lg font-semibold text-white">
                    {latest.result.rootCause?.title ?? "Root cause not identified"}
                  </h3>
                  <Markdown text={latest.result.summary} />
                </>
              ) : latest.status === "failed" ? (
                <p className="text-sm text-red-200">{latest.errorMessage ?? "The RCA run failed."}</p>
              ) : (
                <p className="flex items-center gap-2 text-sm text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" /> Agents are investigating
                </p>
              )}
              <Link className="btn btn-primary justify-self-start" to={`/rca-runs/${latest.id}`}>
                <MessageSquare className="h-4 w-4" />
                Open report and chat
              </Link>
            </div>
          )}
        </section>
        <section className="panel min-w-0 p-5">
          <h2 className="font-semibold text-white">Affected deployment</h2>
          {data.deployment ? (
            <div className="mt-3 grid gap-2 text-sm text-slate-400">
              <div>App: <span className="text-slate-200">{data.app?.displayName ?? data.app?.name}</span></div>
              <div>Deployment: <SmallCode value={data.deployment.kubernetesDeployment} /></div>
              <div>Image: <SmallCode value={data.deployment.image} /></div>
              <div>Namespace: <SmallCode value={data.deployment.namespace} /></div>
              <Link
                className="btn mt-2 justify-self-start"
                to={`/apps/${data.deployment.appId}/deployments/${data.deployment.id}`}
              >
                Open deployment
              </Link>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">No deployment is linked to this incident.</p>
          )}
        </section>
      </div>
      {runs.length > 1 ? (
        <section className="mt-6 grid gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">All RCA runs</h2>
          <RcaRunsTable runs={runs} />
        </section>
      ) : null}
    </>
  );
}

const ACTIVE_RUN_STATUSES = ["pending", "queued", "running"];
const CHAT_SUGGESTIONS = [
  "How do I fix this?",
  "What evidence supports this root cause?",
  "Why does the pod keep restarting?",
];

export function RcaRunPage() {
  const { runId = "" } = useParams();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const run = useQuery({
    queryKey: ["rca", runId],
    queryFn: () => api.rca.get(runId),
    refetchInterval: (query) =>
      ACTIVE_RUN_STATUSES.includes(String(query.state.data?.status)) ? 3000 : false,
  });
  const chat = useQuery({
    queryKey: ["rca", runId, "chat"],
    queryFn: () => api.rca.chat.list(runId),
    enabled: run.data?.status === "completed",
  });
  const send = useMutation({
    mutationFn: (question: string) => api.rca.chat.send(runId, question),
    onMutate: (question) => {
      setPendingQuestion(question);
      setMessage("");
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ["rca", runId, "chat"] });
      setPendingQuestion(null);
    },
  });
  if (run.isLoading) return <LoadingSkeleton />;
  if (run.error) return <ErrorState message={run.error.message} />;
  if (!run.data) return null;
  const data = run.data;
  const report = data.result ?? undefined;
  const active = ACTIVE_RUN_STATUSES.includes(data.status);
  const ask = (question: string) => {
    if (question.trim() && !send.isPending) send.mutate(question.trim());
  };

  return (
    <>
      <PageHeader
        eyebrow="Root cause analysis"
        title={
          report?.rootCause?.title ??
          (active ? "Investigating" : data.status === "failed" ? "RCA failed" : "Root cause not identified")
        }
        description={data.incident?.title ?? `Run ${data.id.slice(0, 8)}`}
        actions={
          <>
            <Link className="btn" to={`/incidents/${data.incidentId}`}>Incident</Link>
            {data.deployment ? (
              <Link className="btn" to={`/apps/${data.deployment.appId}/deployments/${data.deploymentId}`}>
                Deployment
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 content-start gap-5">
          {active ? (
            <section className="panel flex items-center gap-3 p-5 text-sm text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin text-violet-300" />
              Investigator agents are collecting Kubernetes state, logs, metrics and config. This usually takes under a minute.
            </section>
          ) : null}
          {data.status === "failed" ? (
            <ErrorState message={data.errorMessage ?? "The RCA run failed."} />
          ) : null}
          {report ? (
            <>
              <section className="panel p-5">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <StatusBadge status={report.status} />
                  {report.rootCause?.confidence ? (
                    <StatusBadge status={report.rootCause.confidence} />
                  ) : null}
                  {report.rootCause?.category ? (
                    <SmallCode value={report.rootCause.category} />
                  ) : null}
                  <span className="ml-auto text-xs text-slate-500">{timeAgo(report.generatedAt)}</span>
                </div>
                <h2 className="mb-2 font-semibold text-white">Summary</h2>
                <Markdown text={report.summary} />
              </section>
              {report.recommendations?.length ? (
                <section className="panel p-5">
                  <h2 className="mb-3 font-semibold text-white">Recommended fix</h2>
                  <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-300">
                    {report.recommendations.map((item, index) => (
                      <li key={index}><Markdown text={item} /></li>
                    ))}
                  </ol>
                </section>
              ) : null}
              {report.rootCause?.explanation ? (
                <section className="panel p-5">
                  <h2 className="mb-3 font-semibold text-white">Analysis</h2>
                  <Markdown text={report.rootCause.explanation} />
                </section>
              ) : null}
              {report.agentContributions?.length ? (
                <section className="panel p-5">
                  <h2 className="mb-3 font-semibold text-white">Investigator findings</h2>
                  <div className="grid gap-2">
                    {report.agentContributions.map((agent) => (
                      <details key={agent.agent} className="panel-soft p-3">
                        <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm font-medium text-slate-200">
                          {humanize(agent.agent)}
                          {agent.confidence ? <StatusBadge status={agent.confidence} /> : null}
                          <span className="text-xs font-normal text-slate-500">
                            {(agent.evidence ?? []).map((evidence) => evidence.source).join(", ")}
                          </span>
                        </summary>
                        <div className="mt-3 grid gap-3">
                          {(agent.evidence ?? []).length ? (
                            <ul className="grid gap-1 text-xs text-slate-400">
                              {(agent.evidence ?? []).map((evidence, index) => (
                                <li key={index}>
                                  <span className="text-slate-300">{evidence.source}:</span> {evidence.summary}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {agent.findings.map((finding, index) => (
                            <Markdown key={index} text={finding} />
                          ))}
                        </div>
                      </details>
                    ))}
                  </div>
                </section>
              ) : null}
              {report.ruledOutCauses?.length ? (
                <section className="panel p-5">
                  <h2 className="mb-3 font-semibold text-white">Ruled out</h2>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-slate-400">
                    {report.ruledOutCauses.map((item, index) => <li key={index}>{item}</li>)}
                  </ul>
                </section>
              ) : null}
            </>
          ) : null}
        </div>
        <section className="panel flex min-h-[520px] min-w-0 flex-col p-4 xl:sticky xl:top-20 xl:max-h-[calc(100vh-7rem)]">
          <h2 className="flex items-center gap-2 font-semibold text-white">
            <MessageSquare className="h-4 w-4 text-violet-300" />
            Ask the RCA agent
          </h2>
          <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1">
            {data.status !== "completed" ? (
              <p className="text-sm text-slate-500">Chat opens when the analysis is complete.</p>
            ) : null}
            {data.status === "completed" && !chat.data?.length && !pendingQuestion ? (
              <div className="grid gap-2">
                <p className="text-sm text-slate-500">Ask a follow-up about this incident.</p>
                {CHAT_SUGGESTIONS.map((suggestion) => (
                  <button key={suggestion} className="btn justify-start text-left text-sm" onClick={() => ask(suggestion)}>
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : null}
            {chat.data?.map((item, index) => (
              <ChatBubble key={index} role={item.role} content={item.content} />
            ))}
            {pendingQuestion ? (
              <>
                <ChatBubble role="user" content={pendingQuestion} />
                <div className="flex items-center gap-2 text-sm text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" /> Thinking
                </div>
              </>
            ) : null}
            {send.error ? <p className="text-sm text-red-200">{send.error.message}</p> : null}
          </div>
          <form
            className="mt-4 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              ask(message);
            }}
          >
            <input
              className="field"
              value={message}
              disabled={data.status !== "completed"}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Ask a follow-up"
            />
            <button className="btn btn-primary" disabled={!message.trim() || send.isPending} aria-label="Send">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </div>
    </>
  );
}

function ChatBubble({ role, content }: { role: string; content: string }) {
  const user = role === "user";
  return (
    <div className={user ? "ml-8 rounded-lg bg-violet-500/15 p-3" : "mr-4 panel-soft p-3"}>
      <div className="mb-1 text-[11px] uppercase tracking-widest text-violet-300">{user ? "You" : "RCA agent"}</div>
      <Markdown text={content} />
    </div>
  );
}

export function RcaRunsPage() {
  const runs = useQuery({
    queryKey: ["rca", "list"],
    queryFn: () => api.rca.list(),
    refetchInterval: 5000,
  });
  if (runs.isLoading) return <LoadingSkeleton />;
  if (runs.error) return <ErrorState message={runs.error.message} />;
  return (
    <>
      <PageHeader title="RCA runs" description="Every root cause analysis in this workspace, newest first." />
      {runs.data?.length ? (
        <RcaRunsTable runs={runs.data} />
      ) : (
        <EmptyState title="No RCA runs yet" description="Run RCA from a deployment or incident, or let incident detection start one." />
      )}
    </>
  );
}

function RcaRunsTable({ runs }: { runs: RcaRunRecord[] }) {
  return (
    <DataTable
      rows={runs}
      getHref={(run) => `/rca-runs/${run.id}`}
      columns={[
        { key: "status", header: "Status", render: (run) => <StatusBadge status={run.status} /> },
        {
          key: "cause",
          header: "Root cause",
          render: (run) =>
            run.result?.rootCause?.title ??
            (run.status === "failed" ? <span className="text-red-200">{run.errorMessage}</span> : "Pending"),
        },
        { key: "deployment", header: "Deployment", render: (run) => run.deployment?.kubernetesDeployment ?? "" },
        { key: "source", header: "Source", render: (run) => run.source },
        { key: "started", header: "Started", render: (run) => timeAgo(run.createdAt) },
      ]}
    />
  );
}

export function SettingsPage() {
  const auth = useAuth();
  const metrics = useQuery({
    queryKey: ["auth", "metrics"],
    queryFn: api.auth.metrics,
    enabled: auth?.permissions.includes("members:manage"),
  });
  return (
    <>
      <PageHeader title="Settings" description="Current user, workspace, roles, permissions, and session controls." />
      <div className="grid gap-5 xl:grid-cols-2">
        <section className="panel p-5">
          <h2 className="font-semibold text-white">Identity</h2>
          <pre className="mt-3 overflow-auto rounded-lg bg-black/40 p-3 text-xs text-slate-300">
            {JSON.stringify(auth, null, 2)}
          </pre>
          <button
            className="btn mt-4"
            onClick={async () => {
              await api.auth.logout();
              window.location.href = "/login";
            }}
          >
            Logout
          </button>
        </section>
        <section className="panel p-5">
          <h2 className="font-semibold text-white">Auth metrics</h2>
          <pre className="mt-3 overflow-auto rounded-lg bg-black/40 p-3 text-xs text-slate-300">
            {JSON.stringify(metrics.data ?? "members:manage required", null, 2)}
          </pre>
        </section>
      </div>
    </>
  );
}

function BuildsTable({ appId, builds }: { appId: string; builds: BuildRecord[] }) {
  if (!builds.length) {
    return <div className="text-sm text-slate-500">No builds yet.</div>;
  }
  return (
    <DataTable
      rows={builds}
      getHref={(build) => `/apps/${appId}/builds/${build.id}`}
      columns={[
        { key: "status", header: "Status", render: (build) => <StatusBadge status={build.status} /> },
        { key: "strategy", header: "Strategy", render: (build) => build.strategy },
        { key: "branch", header: "Branch", render: (build) => build.branch ?? "main" },
        { key: "updated", header: "Updated", render: (build) => timeAgo(build.updatedAt) },
      ]}
    />
  );
}

function DeploymentsTable({
  appId,
  deployments,
}: {
  appId: string;
  deployments: DeploymentRecord[];
}) {
  const liveStatuses = useQueries({
    queries: deployments.map((deployment) => ({
      queryKey: ["deployments", deployment.id, "status"],
      queryFn: () => api.deployments.status(deployment.id),
      refetchInterval: 5000,
      enabled: deployment.status !== "deleted",
    })),
  });
  if (!deployments.length) {
    return <div className="text-sm text-slate-500">No deployments yet.</div>;
  }
  const statusOf = (deployment: DeploymentRecord) =>
    liveStatuses[deployments.indexOf(deployment)]?.data?.status ?? deployment.status;
  return (
    <DataTable
      rows={deployments}
      getHref={(deployment) => `/apps/${appId}/deployments/${deployment.id}`}
      columns={[
        { key: "status", header: "Status", render: (deployment) => <StatusBadge status={statusOf(deployment)} /> },
        { key: "name", header: "Kubernetes", render: (deployment) => deployment.kubernetesDeployment },
        { key: "image", header: "Image", render: (deployment) => <SmallCode value={deployment.image} /> },
        { key: "public", header: "Exposure", render: (deployment) => deployment.publicHostname ? "public" : "internal" },
      ]}
    />
  );
}

function CreateDeploymentPanel({
  app,
  builds,
  permissions,
}: {
  app: AppRecord;
  builds: BuildRecord[];
  permissions: string[];
}) {
  const queryClient = useQueryClient();
  const form = useForm<CreateDeploymentFormValues, unknown, CreateDeploymentInput>({
    resolver: zodResolver(createDeploymentSchema),
    defaultValues: { port: app.defaultPort ?? 8080, replicas: 1, expose: false, image: app.image ?? "" },
  });
  const create = useMutation({
    mutationFn: (input: CreateDeploymentInput) =>
      api.deployments.create(app.id, {
        image: input.image || undefined,
        buildId: input.buildId || undefined,
        port: input.port,
        replicas: input.replicas,
        expose: input.expose,
        env: parseKeyValueText(input.envText),
        secrets: parseKeyValueText(input.secretsText),
      }),
    onSuccess: () => {
      form.reset({ port: app.defaultPort ?? 8080, replicas: 1, expose: false, image: app.image ?? "" });
      setOpen(false);
      return queryClient.invalidateQueries({ queryKey: ["apps", app.id, "deployments"] });
    },
  });
  const [open, setOpen] = useState(false);
  return (
    <PermissionGate permissions={permissions} require="deployments:write">
      <details
        className="panel-soft w-full max-w-md p-3"
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer text-sm font-medium text-violet-200">Create deployment</summary>
        <form className="mt-4 grid gap-3" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
          <input className="field" {...form.register("image")} placeholder="Image, for example postgres:17" />
          <select className="field" {...form.register("buildId")}>
            <option value="">No build</option>
            {builds.filter((build) => build.status === "succeeded").map((build) => (
              <option key={build.id} value={build.id}>{build.id.slice(0, 8)} {build.image}</option>
            ))}
          </select>
          <div className="grid gap-3 md:grid-cols-2">
            <input className="field" type="number" {...form.register("port")} />
            <input className="field" type="number" {...form.register("replicas")} />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" {...form.register("expose")} />
            Public HTTPS exposure
          </label>
          <textarea className="field min-h-20" {...form.register("envText")} placeholder={"KEY=value\nFEATURE=true"} />
          <textarea className="field min-h-20" {...form.register("secretsText")} placeholder={"SECRET=value"} />
          {create.error ? <p className="text-sm text-red-200">{create.error.message}</p> : null}
          <button className="btn btn-primary justify-self-start" disabled={create.isPending}>
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Deploy
          </button>
        </form>
      </details>
    </PermissionGate>
  );
}

function ResourceSection({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="grid min-w-0 content-start gap-3">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-2 text-sm text-slate-300">
      <span>{label}</span>
      {children}
      {error ? <span className="text-xs text-red-300">{error}</span> : null}
    </label>
  );
}

function LogBlock({ entries }: { entries: string[] }) {
  if (!entries.length) {
    return <div className="log-viewer p-4 text-slate-500">No log lines returned.</div>;
  }
  return (
    <div className="log-viewer p-4">
      {entries.map((entry, index) => (
        <pre key={index} className="whitespace-pre-wrap break-words text-slate-300">
          {entry}
        </pre>
      ))}
    </div>
  );
}

function SmallCode({ value }: { value: string }) {
  return <code className="break-all rounded bg-black/35 px-1.5 py-1 text-xs text-slate-300">{value}</code>;
}
