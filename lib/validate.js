const NAMESPACE_RE = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const METRIC_NAMESPACE_RE = /^[A-Za-z0-9/_.-]+$/;
const METRIC_NAME_RE = /^[A-Za-z0-9_.-]+$/;
const DIMENSION_NAME_RE = /^[A-Za-z0-9_.-]+$/;

function assertNamespace(namespace) {
  const value = String(namespace ?? "default");
  if (!NAMESPACE_RE.test(value)) {
    throw new Error(`Invalid Kubernetes namespace: ${value}`);
  }
  return value;
}

function assertLimit(limit, { min = 1, max = 500, fallback = 20 } = {}) {
  const n = Number(limit ?? fallback);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`limit must be between ${min} and ${max}`);
  }
  return Math.floor(n);
}

function assertHoursBack(hoursBack, fallback = 1) {
  const n = Number(hoursBack ?? fallback);
  if (!Number.isFinite(n) || n < 1 || n > 168) {
    throw new Error("hoursBack must be between 1 and 168");
  }
  return Math.floor(n);
}

function assertMetricNamespace(namespace) {
  const value = String(namespace ?? "").trim();
  if (!METRIC_NAMESPACE_RE.test(value)) {
    throw new Error(`Invalid metric namespace: ${value}`);
  }
  return value;
}

function assertMetricName(metricName) {
  const value = String(metricName ?? "").trim();
  if (!METRIC_NAME_RE.test(value)) {
    throw new Error(`Invalid metric name: ${value}`);
  }
  return value;
}

function assertDimensions(dimensions) {
  if (!Array.isArray(dimensions) || dimensions.length === 0) {
    throw new Error("dimensions must be a non-empty array of {name, value}");
  }
  return dimensions.map((dim, index) => {
    const name = String(dim?.name ?? "").trim();
    const value = String(dim?.value ?? "").trim();
    if (!DIMENSION_NAME_RE.test(name) || !value) {
      throw new Error(`Invalid dimension at index ${index}`);
    }
    return { name, value };
  });
}

function assertSearchToken(value, fieldName = "search token") {
  const trimmed = String(value ?? "").trim();
  if (trimmed.length < 4 || trimmed.length > 256) {
    throw new Error(`${fieldName} must be between 4 and 256 characters`);
  }
  if (/[\s"'`;|&$<>]/.test(trimmed)) {
    throw new Error(`${fieldName} contains invalid characters`);
  }
  return trimmed;
}

function assertTraceId(traceId) {
  return assertSearchToken(traceId, "traceId");
}

function assertLogPrefixes(prefixes) {
  if (!Array.isArray(prefixes) || prefixes.length === 0) {
    throw new Error("logGroupPrefixes must be a non-empty string array");
  }
  return prefixes.map((prefix, index) => {
    const value = String(prefix ?? "").trim();
    if (!value.startsWith("/") || value.length > 512) {
      throw new Error(`Invalid log group prefix at index ${index}: ${value}`);
    }
    return value;
  });
}

export {
  assertDimensions,
  assertHoursBack,
  assertLimit,
  assertLogPrefixes,
  assertMetricName,
  assertMetricNamespace,
  assertNamespace,
  assertSearchToken,
  assertTraceId,
};
