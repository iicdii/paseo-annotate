import type { PluginServerContext } from "@getpaseo/plugin/server";
import { reportFocus, search } from "./server/search";
import { reportFocusRpc, searchRpc } from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  server.handle(searchRpc, search);
  server.handle(reportFocusRpc, reportFocus);
  return () => {};
}
