import type {
  IncidentAction,
  IncidentCounters,
  IncidentThresholds,
  IncidentTransition,
  MonitorState
} from "@api/shared";

export function nextIncidentState(
  state: MonitorState,
  counters: IncidentCounters,
  passed: boolean,
  thresholds: IncidentThresholds
): IncidentTransition {
  if (state === "PAUSED") {
    return { state, counters: { ...counters }, action: "NONE" };
  }

  if (state === "DOWN") {
    if (!passed) {
      return {
        state,
        counters: { ...counters, consecutivePasses: 0 },
        action: "NONE"
      };
    }

    const consecutivePasses = counters.consecutivePasses + 1;
    if (consecutivePasses >= thresholds.recoverThreshold) {
      return {
        state: "UP",
        counters: { consecutiveFailures: 0, consecutivePasses: 0 },
        action: "RESOLVE"
      };
    }

    return {
      state,
      counters: { ...counters, consecutivePasses },
      action: "NONE"
    };
  }

  if (!passed) {
    const consecutiveFailures = counters.consecutiveFailures + 1;
    return {
      state: consecutiveFailures >= thresholds.failThreshold ? "DOWN" : state,
      counters: { consecutiveFailures, consecutivePasses: 0 },
      action: consecutiveFailures >= thresholds.failThreshold ? "OPEN" : "NONE"
    };
  }

  return {
    state: state === "PENDING" ? "UP" : state,
    counters: { consecutiveFailures: 0, consecutivePasses: 0 },
    action: "NONE"
  };
}

export type { IncidentAction };
