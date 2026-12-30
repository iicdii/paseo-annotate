import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * The URL of every chip this plugin attaches. A chip's press opens its URL, and
 * the chip carries no page to open. Paseo 0.20.0 and later ask before opening a
 * custom scheme and then hand it to the OS; `about:` is a scheme they block, so
 * the press does nothing on every platform. Earlier releases ignore any URL that
 * is not HTTP(S). See ADR-016.
 */
export const CHIP_URL = "about:blank";

export const annotationItemSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  url: z.url(),
  text: z.string(),
  resourceType: z.string(),
});

/**
 * The attachment picker's search. Paseo sends only the query.
 *
 * Paseo 0.23 checks `permissions` before the handler runs, and without them only
 * accounts that manage the daemon may call. Earlier releases ignore the field.
 */
export const searchRpc = defineRpc({
  name: "annotate.search",
  input: z.object({ query: z.string() }),
  output: z.object({ items: z.array(annotationItemSchema) }),
  permissions: ["workspace.read"],
});

/** The agent on screen, a ranking hint for `searchRpc`. */
export const reportFocusRpc = defineRpc({
  name: "annotate.report-focus",
  input: z.object({ agentId: z.string().nullable() }),
  output: z.object({ ok: z.boolean() }),
  permissions: ["workspace.read"],
});

