// 只传递文字；模型适配器的输出不直接写入模拟世界。
export interface ModelRequest {
  readonly prompt: string;
}

export interface ModelResponse {
  readonly text: string;
}

export interface ModelPort {
  respond(request: ModelRequest): Promise<ModelResponse>;
}
