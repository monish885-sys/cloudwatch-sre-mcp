/**
 * CloudWatch filter patterns and post-scan message filtering.
 * Removes schema/column false positives (e.g. question_failedto_ans).
 */

const DEFAULT_BROAD_FILTER = "?ERROR ?Exception ?FATAL ?REJECT";

/** Substrings that look like errors but are static schema/code identifiers. */
const FALSE_POSITIVE_SUBSTRINGS = [
  "failedto_ans",
  "question_failedto_ans",
  "_failedto_",
  "failedto_answer",
];

const FALSE_POSITIVE_RE = [
  /\b[a-z][a-z0-9_]*failedto_[a-z0-9_]+\b/i,
  /\bquestion_[a-z0-9_]+_ans\b/i,
];

/** Tokens that cause noisy broad scans when used as optional CloudWatch terms. */
const STRIP_FILTER_TOKENS = new Set(["fail", "?fail"]);

function sanitizeFilterPattern(filterPattern) {
  const raw = String(filterPattern ?? DEFAULT_BROAD_FILTER).trim();
  if (!raw) return DEFAULT_BROAD_FILTER;

  const tokens = raw.split(/\s+/).filter((t) => !STRIP_FILTER_TOKENS.has(t.toLowerCase()));
  if (tokens.length === 0) return DEFAULT_BROAD_FILTER;
  return tokens.join(" ");
}

function isFalsePositiveErrorLine(message) {
  const text = String(message ?? "");
  if (!text) return true;
  const lower = text.toLowerCase();
  if (FALSE_POSITIVE_SUBSTRINGS.some((s) => lower.includes(s))) return true;
  if (FALSE_POSITIVE_RE.some((re) => re.test(text))) return true;
  return false;
}

function filterReportEvents(report) {
  if (!report?.services) return report;

  let removed = 0;
  const services = report.services
    .map((service) => {
      const events = (service.events ?? []).filter((event) => {
        if (isFalsePositiveErrorLine(event.message)) {
          removed += 1;
          return false;
        }
        return true;
      });
      return { ...service, events, errorCount: events.length };
    })
    .filter((s) => s.errorCount > 0);

  const totalEvents = services.reduce((sum, s) => sum + s.errorCount, 0);

  return {
    ...report,
    services,
    summary: {
      ...report.summary,
      servicesWithErrors: services.length,
      totalEvents,
      falsePositivesRemoved: removed,
    },
  };
}

export {
  DEFAULT_BROAD_FILTER,
  FALSE_POSITIVE_SUBSTRINGS,
  filterReportEvents,
  isFalsePositiveErrorLine,
  sanitizeFilterPattern,
};
