import { AgentConnections } from "@/components/admin/agents/agent-connections";

// /admin/agents (admin host: /agents). Agent connections over MCP, tentative contract in
// lib/admin/agent-access.ts (issue #166). Rendered only after the client-side admin guard resolves.
export const instant = false;

export default function Page() {
  return <AgentConnections />;
}
