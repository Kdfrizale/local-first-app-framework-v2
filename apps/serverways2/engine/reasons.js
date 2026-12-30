/**
 * Failures a client or a server retries. Stale data and bad paths would fail the same way again, so they
 * are not retried. Nor is a request its own side refused to send (`throttled`, `circuit_open`).
 */
export const RETRYABLE = new Set(['timeout', 'dependency_timeout', 'connection_limit', 'queue_full', 'oom', 'deadlock', 'node_down', 'shed', 'not_leader']);

/** Failures that are still an answer: the other side served the request, so they are no sign of trouble. */
export const ANSWERED = new Set(['stale_read', 'deadlock', 'incomplete_path']);
