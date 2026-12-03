type WebLocation = Pick<Location, "protocol" | "hostname" | "pathname" | "origin">;

// Only the two game entries served by our own loopback launcher use its relay.
export function playerRelayOrigin(where:WebLocation|undefined=globalThis.location):string|undefined {
  return where?.protocol==="http:" && where.hostname==="127.0.0.1" &&
    (where.pathname==="/town" || where.pathname==="/life.html") ? where.origin : undefined;
}
