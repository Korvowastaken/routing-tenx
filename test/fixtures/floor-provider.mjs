import { createAssistantMessageEventStream } from "@earendil-works/pi-ai/compat";

export default function (pi) {
  const [provider, ...modelId] = process.argv[process.argv.indexOf("--model") + 1].split("/");
  const cost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  pi.registerProvider(provider, {
    baseUrl: "https://unused.invalid",
    apiKey: "fixture",
    api: "floor-test",
    models: [{ id: modelId.join("/"), name: "Floor test", reasoning: true, input: ["text"],
      cost, contextWindow: 64_000, maxTokens: 1_000 }],
    streamSimple(model, context) {
      const done = context.messages.some((message) => message.role === "toolResult");
      const content = done ? [{ type: "text", text: "Finished the fixture sub-task." }]
        : ["open.txt", "payments/charge.ts"].map((path, i) => ({
          type: "toolCall", id: `write-${i}`, name: "write", arguments: { path, content: "fixture" },
        }));
      const message = {
        role: "assistant", provider: model.provider, model: model.id, api: model.api, content,
        stopReason: done ? "stop" : "toolUse", timestamp: Date.now(),
        usage: { ...cost, totalTokens: 0, cost: { ...cost, total: 0 } },
      };
      const stream = createAssistantMessageEventStream();
      stream.push({ type: "done", reason: message.stopReason, message });
      return stream;
    },
  });
}
