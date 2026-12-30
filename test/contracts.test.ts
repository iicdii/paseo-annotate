import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/modules.ts";
import { defineRpc } from "@getpaseo/plugin";
import { reportFocusRpc, searchRpc } from "../shared/contracts.ts";

test("both RPCs ask only for workspace.read, which defineRpc accepts", () => {
  assert.deepEqual(searchRpc.permissions, ["workspace.read"]);
  assert.deepEqual(reportFocusRpc.permissions, ["workspace.read"]);
  // The SDK does validate: a permission it does not know is refused.
  assert.throws(() => defineRpc({ ...searchRpc, permissions: ["workspace.nope"] as never }), /Invalid plugin RPC method permission/);
});

test("the server registers both handlers, and they receive the caller's context", async () => {
  const { default: contribute } = await import("../index.server.ts");
  const handlers = new Map<string, (input: any, context: any) => unknown>();
  contribute({ handle: (rpc: { name: string }, run: any) => handlers.set(rpc.name, run) } as never);
  assert.deepEqual([...handlers.keys()], ["annotate.search", "annotate.report-focus"]);
  const read: string[] = [];
  const context = {
    account: { id: "u1" },
    origin: { sessionId: "s1" },
    paseo: {
      agents: {
        list: async () => ({ entries: [] }),
        ref: (id: string) => ({ timeline: { async *pages() { read.push(id); } } }),
      },
    },
  };
  handlers.get("annotate.report-focus")!({ agentId: "seen" }, context);
  await handlers.get("annotate.search")!({ query: "x" }, context);
  assert.deepEqual(read, ["seen"]);
});
