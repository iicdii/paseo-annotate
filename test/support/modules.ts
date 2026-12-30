/**
 * Lets `node --test` import the plugin's own entry points. Sources import their
 * siblings without an extension, as the plugin bundler expects, and the client
 * entry reaches JSX and host-provided UI modules that do not load in Node.
 * Import this first, then import the module under test with `await import()`.
 */
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

/** Host UI the tests never render, so JSX may compile to calls nobody makes. */
const STUBS: Record<string, string> = {
  "@getpaseo/plugin/client/ui":
    "export const copyText = async () => {}; export const ComposerPill = null, Icon = null, ScrollView = null, TextInput = null;",
  "@getpaseo/plugin/client":
    "export const defineTranslations = ({ resources }) => ({ resources, message: (key) => ({ key }) }); export const useComposers = () => [], useTranslation = () => ({ t: (key) => key });",
  react: "export const useEffect = null, useState = null, useSyncExternalStore = null;",
  "react-native": "export const Platform = { OS: 'ios' }, Pressable = null, Text = null, View = null;",
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (!specifier.startsWith(".")) return nextResolve(specifier, context);
    for (const extension of ["", ".ts"]) {
      try {
        return nextResolve(specifier + extension, context);
      } catch {
        // Try the next one.
      }
    }
    return nextResolve(`${specifier}.tsx`, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("stub:")) return { format: "module", source: STUBS[url.slice(5)]!, shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
