import { DeploymentStatus } from "@prisma/client";
import type { DeploymentPodSummary } from "../kubernetes/kubernetes.service";

// Container waiting reasons that mean the workload cannot start on its own.
const FAILING_WAITING_REASONS = new Set([
  "CrashLoopBackOff",
  "ImagePullBackOff",
  "ErrImagePull",
  "InvalidImageName",
  "CreateContainerConfigError",
  "CreateContainerError",
  "RunContainerError",
]);

export interface LiveReplicaStatus {
  desiredReplicas: number;
  readyReplicas: number;
}

// Derives the stored deployment status from live Kubernetes state. Stopped and
// deleted are user intents and are never overridden; everything else follows
// what the cluster reports, so a crash-looping deployment shows as failed and
// recovers to running once its pods become ready again.
export function deriveDeploymentStatus(
  stored: DeploymentStatus,
  live: LiveReplicaStatus,
  pods: DeploymentPodSummary[],
): DeploymentStatus {
  if (
    stored === DeploymentStatus.stopped ||
    stored === DeploymentStatus.deleted
  ) {
    return stored;
  }

  if (live.desiredReplicas > 0 && live.readyReplicas >= live.desiredReplicas) {
    return DeploymentStatus.running;
  }

  if (pods.some(isPodFailing)) {
    return DeploymentStatus.failed;
  }

  // Still rolling out: keep "creating", but a previously running deployment
  // that lost readiness without a clear failure stays as it was.
  return stored === DeploymentStatus.failed
    ? DeploymentStatus.creating
    : stored;
}

function isPodFailing(pod: DeploymentPodSummary): boolean {
  if (pod.phase === "Failed") {
    return true;
  }

  return pod.containers.some((container) => {
    const waitingReason = readWaitingReason(container.state);

    return (
      (waitingReason !== undefined &&
        FAILING_WAITING_REASONS.has(waitingReason)) ||
      container.restartCount >= 3
    ) && container.ready !== true;
  });
}

function readWaitingReason(state: unknown): string | undefined {
  if (!state || typeof state !== "object") {
    return undefined;
  }

  const waiting = (state as { waiting?: { reason?: unknown } }).waiting;

  return typeof waiting?.reason === "string" ? waiting.reason : undefined;
}
