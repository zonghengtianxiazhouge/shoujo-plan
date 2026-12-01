import type { ModelPort, ModelRequest, ModelResponse } from "./port.ts";

export class MockModel implements ModelPort {
  async respond({ prompt }: ModelRequest): Promise<ModelResponse> {
    return { text: `[模拟模型] ${prompt}` };
  }
}
