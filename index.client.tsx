import type { PluginClientContext } from "@getpaseo/plugin/client";
import { installAnnotations } from "./client/runtime";
import { annotationSource } from "./client/source";

export default function contribute(client: PluginClientContext) {
  const removeSource = client.addAttachmentSource(annotationSource);
  // Text selection, highlights and badges need the DOM: desktop and web only.
  const removeAnnotations = installAnnotations(client);
  return () => {
    removeAnnotations();
    removeSource();
  };
}
