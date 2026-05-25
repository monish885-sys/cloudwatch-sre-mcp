import {
  buildClusterScanCommand,
  buildInsightsScanCommand,
} from "./build-scan-command.js";
import { config } from "./config.js";
import { filterReportEvents, sanitizeFilterPattern } from "./error-filter.js";
import { filterPatternToInsightsRegex } from "./filter-to-insights.js";
import {
  buildScanReport,
  formatCleanReport,
  formatHumanReport,
  formatScanBrief,
} from "./format-report.js";
import { parseScanStdout } from "./parse-scan.js";
import { runRemoteScript } from "./remote.js";
import { checkVolumeWarning } from "./scan-volume-check.js";

function resolveScanMode(mode, isTrace, filterPattern) {
  const raw = String(mode ?? config.scanMode).toLowerCase();
  const normalized = ["auto", "exact", "insights"].includes(raw) ? raw : "auto";
  if (normalized === "exact") return "exact";
  if (normalized === "insights") return "insights";
  if (isTrace || filterPatternToInsightsRegex(filterPattern) === null) {
    return "exact";
  }
  return "insights";
}

function isWidenableScanError(error) {
  const msg = String(error?.message ?? error);
  return /timed out|timeout|maxBuffer|ssh exited|ECONNRESET/i.test(msg);
}

async function executeScan(remoteScript, scanEngine) {
  const { stdout } = await runRemoteScript(remoteScript);
  return { stdout, scanEngine };
}

function buildReportFromStdout({
  stdout,
  prefix,
  filterPattern,
  limit,
  hoursBack,
  startedAt,
  completedAt,
}) {
  const { rows, groupsScanned, parseWarnings } = parseScanStdout(stdout);
  let report = buildScanReport({
    prefix,
    filterPattern,
    limit,
    hoursBack,
    startedAt,
    completedAt,
    groupsScanned,
    rows,
    parseWarnings,
  });
  report = filterReportEvents(report);
  return { report };
}

function finalizeReport(report, { hoursBack, scanEngine }) {
  const volumeWarnings = checkVolumeWarning(report, { hoursBack, scanEngine });
  return { report, scanEngine, volumeWarnings };
}

async function runClusterScanInner({
  prefix,
  filterPattern: rawFilterPattern,
  limit,
  hoursBack,
  startedAt = new Date(),
  mode,
  isTrace = false,
}) {
  const filterPattern = sanitizeFilterPattern(rawFilterPattern);
  const requestedMode = String(mode ?? config.scanMode).toLowerCase();
  const chosenMode = resolveScanMode(requestedMode, isTrace, filterPattern);
  const allowExactFallback = requestedMode === "auto" && chosenMode === "insights";

  async function runExactScan() {
    const remoteScript = buildClusterScanCommand({
      prefix,
      filterPattern,
      limit,
      hoursBack,
    });
    const { stdout, scanEngine } = await executeScan(remoteScript, "exact");
    const completedAt = new Date();
    const { report } = buildReportFromStdout({
      stdout,
      prefix,
      filterPattern,
      limit,
      hoursBack,
      startedAt,
      completedAt,
    });
    return finalizeReport(report, { hoursBack, scanEngine });
  }

  if (chosenMode !== "insights") {
    return runExactScan();
  }

  const insightsRegex = filterPatternToInsightsRegex(filterPattern);
  try {
    const remoteScript = buildInsightsScanCommand({
      prefix,
      filterPattern,
      insightsRegex,
      limit,
      hoursBack,
    });
    const { stdout, scanEngine } = await executeScan(remoteScript, "insights");
    const completedAt = new Date();
    const { report } = buildReportFromStdout({
      stdout,
      prefix,
      filterPattern,
      limit,
      hoursBack,
      startedAt,
      completedAt,
    });
    if (!allowExactFallback || report.summary.totalEvents > 0) {
      return finalizeReport(report, { hoursBack, scanEngine });
    }
  } catch (error) {
    if (!allowExactFallback) {
      throw error;
    }
  }

  return runExactScan();
}

async function runClusterScan(params) {
  try {
    return await runClusterScanInner(params);
  } catch (error) {
    if (params._widened || !isWidenableScanError(error)) {
      throw error;
    }
    return runClusterScanInner({
      ...params,
      hoursBack: Math.min(168, Math.max((params.hoursBack ?? 1) * 2, 24)),
      limit: Math.min(100, (params.limit ?? 5) * 2),
      mode: "exact",
      _widened: true,
    });
  }
}

function formatScanMarkdown(
  report,
  { title, emptyText, useCleanWhenEmpty = false, scanEngine, volumeWarnings }
) {
  let markdown;
  if (report.summary.totalEvents === 0 && useCleanWhenEmpty) {
    markdown = formatCleanReport(report);
  } else if (report.summary.totalEvents === 0) {
    markdown = formatScanBrief(report, { title, emptyText });
  } else if (title === "App log scan") {
    markdown = formatHumanReport(report);
  } else {
    markdown = formatScanBrief(report, { title, emptyText });
  }

  if (scanEngine && title && markdown.startsWith(`## ${title}`)) {
    markdown = markdown.replace(`## ${title}`, `## ${title} · ${scanEngine}`);
  }

  if (volumeWarnings?.length) {
    markdown += ["", "**Volume / coverage warnings:**", ...volumeWarnings.map((w) => `- ${w}`)].join(
      "\n"
    );
  }

  return markdown;
}

export { formatScanMarkdown, resolveScanMode, runClusterScan };
