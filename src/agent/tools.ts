/** Контракт інструмента агентного циклу. Типи перенесено з Лаб. 1; інструменти курсової — у src/study/tools.ts. */
export type ToolOutcome = 'ok' | 'error' | 'denied';

export interface AgentTool {
  readonly name: string;
  readonly description: string;
  readonly jsonSchema: Record<string, unknown>;
  run(input: unknown): Promise<{
    readonly outcome: ToolOutcome;
    readonly content: string;
  }>;
}

export interface LogEntry {
  readonly ts: string;
  readonly tool: string;
  readonly input: unknown;
  readonly result: ToolOutcome;
  readonly session: string;
  readonly source: 'agent-loop';
}
