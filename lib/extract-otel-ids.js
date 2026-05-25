const TRACE_RE =
  /"(?:traceId|trace_id)"\s*:\s*"([a-f0-9]{16,64})"/i;
const STUDENT_RE = /"(?:studentId|student_id)"\s*:\s*"([a-f0-9]{8,64})"/i;
const SPAN_RE = /"(?:spanId|span_id)"\s*:\s*"([a-f0-9]{8,32})"/i;
const PARENT_SPAN_RE =
  /"(?:parentSpanId|parent_span_id)"\s*:\s*"([a-f0-9]{8,32})"/i;
const CORRELATION_RE =
  /"(?:correlationId|correlation_id)"\s*:\s*"([^"]{4,128})"/i;
const REQUEST_RE = /"(?:requestId|request_id)"\s*:\s*"([^"]{4,128})"/i;
const TASK_PROGRESS_RE =
  /"(?:taskProgressId|task_progress_id)"\s*:\s*"([a-f0-9]{8,64})"/i;
const JOURNEY_RE = /"(?:journeyId|journey_id)"\s*:\s*"([a-f0-9]{8,64})"/i;
const ISO_TIMESTAMP_RE =
  /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/;

const SERVICE_PREFIX = {
  schoolai: "/eks/prod/default/schoolai-service",
  "schoolai-service": "/eks/prod/default/schoolai-service",
  "learn-app": "/eks/prod/default/learn-app-api",
  "learn-app-api": "/eks/prod/default/learn-app-api",
  webhook: "/eks/prod/default/web-hook-api",
  "web-hook": "/eks/prod/default/web-hook-api",
  "web-hook-api": "/eks/prod/default/web-hook-api",
  moengage: "/eks/prod/default/web-hook-api",
};

function pick(re, text) {
  const match = String(text ?? "").match(re);
  return match?.[1]?.trim() || undefined;
}

function extractOtelIdsFromText(text) {
  const source = String(text ?? "");
  const tsMatch = source.match(ISO_TIMESTAMP_RE);
  return {
    traceId: pick(TRACE_RE, source),
    studentId: pick(STUDENT_RE, source),
    spanId: pick(SPAN_RE, source),
    parentSpanId: pick(PARENT_SPAN_RE, source),
    correlationId: pick(CORRELATION_RE, source),
    requestId: pick(REQUEST_RE, source),
    taskProgressId: pick(TASK_PROGRESS_RE, source),
    journeyId: pick(JOURNEY_RE, source),
    eventTimestamp: tsMatch?.[0],
  };
}

function inferLogGroupPrefix(text, explicitPrefix) {
  if (explicitPrefix) return explicitPrefix;
  const lower = String(text ?? "").toLowerCase();
  for (const [key, prefix] of Object.entries(SERVICE_PREFIX)) {
    if (lower.includes(key)) return prefix;
  }
  if (/\/eks\/prod\/default\//.test(text)) {
    const m = text.match(/\/eks\/prod\/default\/[a-z0-9-]+/i);
    if (m) return m[0].endsWith("/") ? m[0] : `${m[0]}/`;
  }
  return undefined;
}

function mergeIncidentIds(extracted, args = {}) {
  return {
    traceId: args.traceId ?? extracted.traceId,
    studentId: args.studentId ?? extracted.studentId,
    spanId: args.spanId ?? extracted.spanId,
    parentSpanId: args.parentSpanId ?? extracted.parentSpanId,
    correlationId: args.correlationId ?? extracted.correlationId,
    requestId: args.requestId ?? extracted.requestId,
    taskProgressId: args.taskProgressId ?? extracted.taskProgressId,
    journeyId: args.journeyId ?? extracted.journeyId,
    eventTimestamp: args.eventTimestamp ?? extracted.eventTimestamp,
  };
}

export {
  extractOtelIdsFromText,
  inferLogGroupPrefix,
  mergeIncidentIds,
  SERVICE_PREFIX,
};
