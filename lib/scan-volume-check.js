import { config } from "./config.js";

/**
 * Warn when a broad scan likely skipped groups or under-fetched (e.g. Insights cap).
 */
function checkVolumeWarning(report, { hoursBack, scanEngine }) {
  const groupsScanned = report?.summary?.logGroupsScanned ?? 0;
  const totalEvents = report?.summary?.totalEvents ?? 0;
  const warnings = [];

  const minGroups = config.volumeMinGroupsScanned;
  const baseline = config.volumeBaselineEventsPer72h;
  const scale = Math.max(1, hoursBack / 72);
  const expectedFloor = Math.floor(baseline * scale * 0.15);

  if (groupsScanned >= minGroups && totalEvents < expectedFloor && hoursBack >= 24) {
    warnings.push(
      `Low event volume: ${totalEvents} hits across ${groupsScanned} groups in ${hoursBack}h ` +
        `(expected roughly ≥${expectedFloor} for a healthy prod cluster). ` +
        `Verify pagination, scan engine (${scanEngine}), and timeout retries.`
    );
  }

  if (groupsScanned < minGroups && hoursBack >= 24) {
    warnings.push(
      `Only ${groupsScanned} log groups discovered (threshold ${minGroups}). ` +
        `Some groups may have been skipped — check prefix and describe-log-groups pagination.`
    );
  }

  if (report?.summary?.falsePositivesRemoved > 0) {
    warnings.push(
      `Filtered ${report.summary.falsePositivesRemoved} schema/column false-positive line(s) (e.g. failedto_ans).`
    );
  }

  return warnings;
}

function formatVolumeWarnings(warnings) {
  if (!warnings?.length) return "";
  return ["", "**Volume / coverage warnings:**", ...warnings.map((w) => `- ${w}`)].join("\n");
}

export { checkVolumeWarning, formatVolumeWarnings };
