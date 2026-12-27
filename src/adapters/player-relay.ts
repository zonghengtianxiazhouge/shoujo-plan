type WebLocation = Pick<Location, "protocol" | "hostname" | "pathname" | "origin">;

// Only the local 3D inspection page uses the relay. Windows has its own IPC.
export function playerRelayOrigin(where:WebLocation|undefined=globalThis.location):string|undefined {
  return where?.protocol==="http:" && where.hostname==="127.0.0.1" &&
    where.pathname==="/life.html" ? where.origin : undefined;
}
