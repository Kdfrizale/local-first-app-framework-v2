// Every number the network model uses, each with where it comes from.
// published: a standard, a vendor's documented default or measurement. measured: timed here on one
// cloud core. assumed: a reasonable choice with no source behind it.
const c = (value, source, note) => ({ value, source, note });

export const NET_COSTS = {
  mssBytes: c(1460, 'published', 'Ethernet 1500 byte packet less 40 bytes of IPv4 and TCP headers'),
  initialWindow: c(10, 'published', 'RFC 6928'),
  maxWindow: c(4096, 'assumed', 'segments a receiver will let be in flight (about 6 MB)'),
  dupAcks: c(3, 'published', 'RFC 5681 fast retransmit'),
  initialRtoMs: c(1000, 'published', 'RFC 6298, and RFC 9002 is close to it for QUIC'),
  minRtoMs: c(200, 'published', 'Linux TCP_RTO_MIN, used here as the floor of 4 x the variation'),
  quicAckDelayMs: c(25, 'published', 'RFC 9000 max_ack_delay default, part of QUIC\'s probe timeout'),
  signRsaMs: c(0.32, 'measured', 'one RSA-2048 signature'),
  signEcdsaMs: c(0.024, 'measured', 'one ECDSA P-256 signature'),
  resumeCpuMs: c(0.01, 'assumed', 'server work to resume a session'),
  clientRttMs: c(50, 'assumed', 'the default client, the same as the engine without a network'),
  dcRttMs: c(0.5, 'assumed', 'between two servers in one data centre'),
  h1ConnsPerHost: c(6, 'published', 'Chrome and Firefox'),
  maxStreams: c(100, 'published', 'RFC 9113 recommends no fewer than 100'),
  keepAliveMs: c(75_000, 'published', 'nginx keepalive_timeout default'),
  dbPoolSize: c(10, 'published', 'HikariCP maximumPoolSize default'),
  poolTimeoutMs: c(30_000, 'published', 'HikariCP connectionTimeout default'),
  internalPoolSize: c(100, 'assumed', 'connections one server opens to another service or cache'),
  internalIdleMs: c(60_000, 'assumed', 'idle time before a server-to-server connection is closed'),
  dnsResolverMs: c(5, 'assumed', 'round trip to the resolver'),
  dnsLookupMs: c(50, 'assumed', 'extra time when the resolver has to ask further'),
  dnsTtlSec: c(60, 'assumed', 'how long an answer is kept'),
  errorBytes: c(300, 'assumed', 'size of an error response'),
};
export const N = Object.fromEntries(Object.entries(NET_COSTS).map(([k, v]) => [k, v.value]));

/** Round trips for distance. Azure publishes these medians from East US; the rest are assumed. */
export const CLIENT_PRESETS = {
  nearby: { rttMs: 8, source: 'published (Azure East US to East US 2)' },
  coast: { rttMs: 69, source: 'published (Azure East US to West US)' },
  europe: { rttMs: 83, source: 'published (Azure East US to West Europe)' },
  broadband: { rttMs: 20, downMbps: 100, upMbps: 20, source: 'assumed' },
  mobile: { rttMs: 60, jitterMs: 20, downMbps: 20, upMbps: 5, loss: 0.01, source: 'assumed' },
};

const CLIENT = { share: 1, rttMs: N.clientRttMs, jitterMs: 0, downMbps: 0, upMbps: 0, loss: 0, burst: 0, bufferKb: 0, http: 'h2', tls: true, resume: true, earlyData: false };

/** `sc.net` with every setting filled in. 0 for a bandwidth or a buffer means no limit. */
export function netSettings(net = {}) {
  const o = net === true ? {} : net;
  const clients = (o.clients ?? [{}]).map((g) => ({ ...CLIENT, ...g }));
  const total = clients.reduce((a, g) => a + g.share, 0);
  if (!(total > 0)) throw new Error('client shares must add up to more than 0');
  for (const g of clients) if (!['h1', 'h2', 'h3'].includes(g.http)) throw new Error(`unknown protocol ${g.http}`);
  return {
    users: Math.max(1, Math.round(o.users ?? 1000)),
    clients, total,
    keepAliveMs: o.keepAliveMs ?? N.keepAliveMs,
    maxStreams: o.maxStreams ?? N.maxStreams,
    slowStartAfterIdle: o.slowStartAfterIdle ?? true,
    signMs: o.signMs ?? N.signEcdsaMs,
    resumeMs: o.resumeMs ?? N.resumeCpuMs,
    dns: o.dns === false ? null : { resolverMs: N.dnsResolverMs, lookupMs: N.dnsLookupMs, ttlSec: N.dnsTtlSec, ...o.dns },
    dc: { rttMs: N.dcRttMs, jitterMs: 0, loss: 0, burst: 0, ...o.dc },
    pool: { size: null, timeoutMs: N.poolTimeoutMs, idleMs: N.internalIdleMs, maxAgeMs: 0, keepAlive: true, http: 'h1', tls: false, ...o.pool },
  };
}
