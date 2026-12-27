type Protocol = "chat" | "responses" | "anthropic";
declare const wire:{
  readonly suffix:Readonly<Record<Protocol,string>>;
  providerAddress(raw:string,protocol:Protocol):string;
  publicOutput(protocol:Protocol,reply:unknown):{finish:unknown;parts:string[];complete:boolean};
};
export = wire;
