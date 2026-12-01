// 仅面向自动恢复。手动存档是独立文件，不通过此端口。
export interface RuntimeCacheStore {
  read(): string | null;
  write(text: string): void;
}
