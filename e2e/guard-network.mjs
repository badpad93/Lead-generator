// Preloaded into the Next.js server during end-to-end runs
// (NODE_OPTIONS=--import ./e2e/guard-network.mjs). Any DNS lookup for a host
// other than localhost fails, so no test can reach a real payment provider,
// email service, QuickBooks, Google or production database, whatever the
// code under test tries to do. Blocked hosts are logged for the report.
import dns from "node:dns";

const LOCAL = new Set(["localhost", "127.0.0.1", "::1"]);

function blocked(hostname) {
  console.warn(`[e2e-network-guard] blocked outbound lookup: ${hostname}`);
  const err = new Error(`e2e network guard: ${hostname} is not reachable in tests`);
  err.code = "ENOTFOUND";
  return err;
}

const originalLookup = dns.lookup;
dns.lookup = function guardedLookup(hostname, options, callback) {
  const cb = typeof options === "function" ? options : callback;
  if (!LOCAL.has(hostname)) return process.nextTick(() => cb(blocked(hostname)));
  return originalLookup.call(dns, hostname, options, callback);
};

const originalPromiseLookup = dns.promises.lookup;
dns.promises.lookup = function guardedPromiseLookup(hostname, options) {
  if (!LOCAL.has(hostname)) return Promise.reject(blocked(hostname));
  return originalPromiseLookup.call(dns.promises, hostname, options);
};
