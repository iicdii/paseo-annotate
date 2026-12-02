import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const annotationItemSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  url: z.url(),
  text: z.string(),
  resourceType: z.string(),
});

/** The attachment picker's search. Paseo sends only the query. */
export const searchRpc = defineRpc({
  name: "annotate.search",
  input: z.object({ query: z.string() }),
  output: z.object({ items: z.array(annotationItemSchema) }),
});

/** The agent on screen, a ranking hint for `searchRpc`. */
export const reportFocusRpc = defineRpc({
  name: "annotate.report-focus",
  input: z.object({ agentId: z.string().nullable() }),
  output: z.object({ ok: z.boolean() }),
});

