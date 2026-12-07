// Decision traces: one JSON object per line. Directory from ROUTE_TRACE_DIR
// (Harbor runs point it at /logs/agent so traces come back with the trial).

import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export class TraceWriter {
  readonly file: string;
  constructor(dir: string, sessionId: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, `route-${sessionId}.jsonl`);
  }
  write(kind: string, data: Record<string, unknown>): void {
    try {
      appendFileSync(this.file, JSON.stringify({ kind, at: new Date().toISOString(), ...data }) + "\n");
    } catch {
      // A trace write must never break the agent's run.
    }
  }
}
