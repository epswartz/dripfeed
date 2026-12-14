import ipaddr from "ipaddr.js";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { isIP } from "node:net";

/**
 * SSRF address policy. We only ever connect to globally-routable unicast
 * addresses. ipaddr.js classifies ranges (loopback, private, linkLocal incl.
 * 169.254.169.254 cloud metadata, uniqueLocal fc00::/7, carrierGradeNat,
 * multicast, reserved, 6to4, teredo, rfc6052/NAT64, ...); anything that is not
 * plain "unicast" is refused. IPv4-mapped IPv6 (::ffff:10.0.0.1) is unwrapped
 * first so it is judged as the IPv4 address it really is.
 */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  let addr = ipaddr.parse(address);
  if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) {
    addr = (addr as ipaddr.IPv6).toIPv4Address();
  }
  const range = addr.range();
  if (range !== "unicast") return false;
  if (addr.kind() === "ipv4") {
    // Belt and braces for ranges some ipaddr.js versions file under "unicast".
    const blocked: [string, number][] = [
      ["0.0.0.0", 8],
      ["100.64.0.0", 10],
      ["192.0.0.0", 24],
      ["198.18.0.0", 15],
    ];
    const v4 = addr as ipaddr.IPv4;
    if (blocked.some(([net, bits]) => v4.match(ipaddr.IPv4.parse(net), bits))) return false;
  } else {
    // Only the global unicast block 2000::/3 is allowed for IPv6.
    if (!(addr as ipaddr.IPv6).match(ipaddr.IPv6.parse("2000::"), 3)) return false;
  }
  return true;
}

export type AddressPolicy = (address: string) => boolean;

export class BlockedAddressError extends Error {
  readonly code = "blocked";
  constructor(host: string, address: string) {
    super(`refusing to connect to non-public address for ${host} (${address})`);
  }
}

type LookupFn = (
  hostname: string,
  options: { all?: boolean; family?: number | string },
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
) => void;

export type Resolver = (hostname: string) => Promise<LookupAddress[]>;

export const systemResolver: Resolver = (hostname) =>
  new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true, verbatim: true }, (err, addrs) => (err ? reject(err) : resolve(addrs)));
  });

/**
 * A `lookup` for net/tls/undici `connect` that resolves the name ONCE and
 * refuses if ANY resolved address is non-public. Because the socket connects
 * to exactly the address returned here, there is no DNS-rebinding window
 * between "check" and "use".
 */
export function guardedLookup(resolver: Resolver, policy: AddressPolicy): LookupFn {
  return (hostname, options, callback) => {
    resolver(hostname).then(
      (addrs) => {
        if (addrs.length === 0) {
          const e: NodeJS.ErrnoException = new Error(`no addresses for ${hostname}`);
          e.code = "ENOTFOUND";
          return callback(e, "", 0);
        }
        const bad = addrs.find((a) => !policy(a.address));
        if (bad) return callback(new BlockedAddressError(hostname, bad.address), "", 0);
        const fam = options.family === 6 || options.family === "IPv6" ? 6 : options.family === 4 || options.family === "IPv4" ? 4 : 0;
        const usable = fam ? addrs.filter((a) => a.family === fam) : addrs;
        if (usable.length === 0) {
          const e: NodeJS.ErrnoException = new Error(`no IPv${fam} addresses for ${hostname}`);
          e.code = "ENOTFOUND";
          return callback(e, "", 0);
        }
        if (options.all) return callback(null, usable);
        const first = usable[0]!;
        return callback(null, first.address, first.family);
      },
      (err: NodeJS.ErrnoException) => callback(err, "", 0),
    );
  };
}

/** Literal IPs in the URL never hit `lookup`, so check them up front. */
export function checkLiteralHost(hostname: string, policy: AddressPolicy): void {
  const bare = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  if (isIP(bare) && !policy(bare)) throw new BlockedAddressError(hostname, bare);
}
