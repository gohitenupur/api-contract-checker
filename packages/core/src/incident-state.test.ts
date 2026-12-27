import { describe, expect, it } from "vitest";

import { nextIncidentState } from "./incident-state.js";

const thresholds = { failThreshold: 2, recoverThreshold: 2 };

describe("nextIncidentState", () => {
  it("increments failures and resets passes while UP", () => {
    expect(nextIncidentState("UP", { consecutiveFailures: 0, consecutivePasses: 3 }, false, thresholds)).toEqual({
      state: "UP",
      counters: { consecutiveFailures: 1, consecutivePasses: 0 },
      action: "NONE"
    });
  });

  it("opens from UP when failures reach the threshold", () => {
    expect(nextIncidentState("UP", { consecutiveFailures: 1, consecutivePasses: 0 }, false, thresholds)).toEqual({
      state: "DOWN",
      counters: { consecutiveFailures: 2, consecutivePasses: 0 },
      action: "OPEN"
    });
  });

  it("opens from PENDING on the first failure when failThreshold is one", () => {
    expect(nextIncidentState("PENDING", { consecutiveFailures: 0, consecutivePasses: 0 }, false, {
      failThreshold: 1,
      recoverThreshold: 2
    })).toEqual({
      state: "DOWN",
      counters: { consecutiveFailures: 1, consecutivePasses: 0 },
      action: "OPEN"
    });
  });

  it("resets failures and moves PENDING to UP on a pass", () => {
    expect(nextIncidentState("PENDING", { consecutiveFailures: 2, consecutivePasses: 0 }, true, thresholds)).toEqual({
      state: "UP",
      counters: { consecutiveFailures: 0, consecutivePasses: 0 },
      action: "NONE"
    });
  });

  it("resets a failure streak after a pass so a later failure does not open", () => {
    const afterFirstFailure = nextIncidentState("UP", { consecutiveFailures: 0, consecutivePasses: 0 }, false, thresholds);
    const afterPass = nextIncidentState(afterFirstFailure.state, afterFirstFailure.counters, true, thresholds);

    expect(nextIncidentState(afterPass.state, afterPass.counters, false, thresholds)).toEqual({
      state: "UP",
      counters: { consecutiveFailures: 1, consecutivePasses: 0 },
      action: "NONE"
    });
  });

  it("resets passes when DOWN checks fail", () => {
    expect(nextIncidentState("DOWN", { consecutiveFailures: 4, consecutivePasses: 1 }, false, thresholds)).toEqual({
      state: "DOWN",
      counters: { consecutiveFailures: 4, consecutivePasses: 0 },
      action: "NONE"
    });
  });

  it("increments passes while DOWN", () => {
    expect(nextIncidentState("DOWN", { consecutiveFailures: 2, consecutivePasses: 0 }, true, thresholds)).toEqual({
      state: "DOWN",
      counters: { consecutiveFailures: 2, consecutivePasses: 1 },
      action: "NONE"
    });
  });

  it("resolves from DOWN when passes reach the threshold", () => {
    expect(nextIncidentState("DOWN", { consecutiveFailures: 2, consecutivePasses: 1 }, true, thresholds)).toEqual({
      state: "UP",
      counters: { consecutiveFailures: 0, consecutivePasses: 0 },
      action: "RESOLVE"
    });
  });

  it("resolves on the first pass when recoverThreshold is one", () => {
    expect(nextIncidentState("DOWN", { consecutiveFailures: 1, consecutivePasses: 0 }, true, {
      failThreshold: 2,
      recoverThreshold: 1
    })).toEqual({
      state: "UP",
      counters: { consecutiveFailures: 0, consecutivePasses: 0 },
      action: "RESOLVE"
    });
  });

  it("leaves PAUSED unchanged", () => {
    expect(nextIncidentState("PAUSED", { consecutiveFailures: 2, consecutivePasses: 3 }, false, thresholds)).toEqual({
      state: "PAUSED",
      counters: { consecutiveFailures: 2, consecutivePasses: 3 },
      action: "NONE"
    });
  });
});
