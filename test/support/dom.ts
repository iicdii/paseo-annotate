/**
 * Just enough of a browser for the plugin's DOM modules to run under `node --test`:
 * elements with attributes, the attribute selectors `client/dom/host.ts` uses,
 * and event targets that count their listeners. It lays nothing out.
 */

type Listener = (event: any) => void;

export class FakeTarget {
  readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  dispatchEvent(event: any): boolean {
    for (const listener of [...(this.listeners.get(event.type) ?? [])]) listener(event);
    return true;
  }
  listenerCount(type?: string): number {
    if (type) return this.listeners.get(type)?.size ?? 0;
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }
}

/** One compound selector: `tag`, `#id`, `.class`, `[a]`, `[a="v"]`, `[a^="v"]`. */
function matchesCompound(element: FakeElement, selector: string): boolean {
  const part = /^(?:([a-z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:(\^?=)"([^"]*)")?\])/;
  let rest = selector.trim();
  if (!rest) throw new Error("Empty selector");
  while (rest) {
    const match = part.exec(rest);
    if (!match) throw new Error(`Selector not supported by the fake DOM: ${selector}`);
    const [all, tag, id, name, attribute, operator, value] = match;
    if (tag && element.tagName.toLowerCase() !== tag) return false;
    if (id && element.getAttribute("id") !== id) return false;
    if (name && !(element.getAttribute("class") ?? "").split(" ").includes(name)) return false;
    if (attribute) {
      const actual = element.getAttribute(attribute);
      if (actual === null) return false;
      if (operator === "=" && actual !== value) return false;
      if (operator === "^=" && !actual.startsWith(value!)) return false;
    }
    rest = rest.slice(all.length);
  }
  return true;
}

export class FakeElement extends FakeTarget {
  readonly nodeType = 1;
  readonly tagName: string;
  parentElement: FakeElement | null = null;
  children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly style = { setProperty() {}, removeProperty() {} };
  readonly classList = { toggle() {}, add() {}, remove() {} };
  textContent = "";
  value = "";
  visible = true;
  /** Set once `innerHTML` was written: queries then answer with one blank element per selector. */
  private parts: Map<string, FakeElement> | null = null;

  constructor(tag = "div", attributes: Record<string, string> = {}, children: FakeElement[] = []) {
    super();
    this.tagName = tag.toUpperCase();
    for (const [name, value] of Object.entries(attributes)) this.attributes.set(name, value);
    for (const child of children) this.appendChild(child);
  }
  set innerHTML(_: string) {
    this.parts = new Map();
  }
  get childElementCount(): number {
    return this.children.length;
  }
  get isConnected(): boolean {
    return (globalThis as any).document?.documentElement.contains(this) ?? false;
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  appendChild<T extends FakeElement>(child: T): T {
    child.remove();
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  replaceChildren(...children: FakeElement[]): void {
    for (const child of [...this.children]) child.remove();
    for (const child of children) this.appendChild(child);
  }
  remove(): void {
    const siblings = this.parentElement?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }
  attachShadow(): FakeElement {
    return new FakeElement("shadow-root");
  }
  contains(other: FakeElement | null): boolean {
    for (let node = other; node; node = node.parentElement) if (node === this) return true;
    return false;
  }
  matches(selector: string): boolean {
    return selector.split(",").some((part) => matchesCompound(this, part));
  }
  closest(selector: string): FakeElement | null {
    for (let node: FakeElement | null = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    return null;
  }
  querySelectorAll(selector: string): FakeElement[] {
    return this.children.flatMap((child) => [
      ...(selector === "*" || child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector: string): FakeElement | null {
    if (!this.parts) return this.querySelectorAll(selector)[0] ?? null;
    if (!this.parts.has(selector)) this.parts.set(selector, new FakeElement());
    return this.parts.get(selector)!;
  }
  getClientRects(): unknown[] {
    for (let node: FakeElement | null = this; node; node = node.parentElement) if (!node.visible) return [];
    return [{}];
  }
  getBoundingClientRect() {
    return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
}

/** Installs `document` and `window`. Timers and frames follow the global ones, so mocked timers apply. */
export function installDom() {
  const body = new FakeElement("body");
  const head = new FakeElement("head");
  const root = new FakeElement("html", {}, [head, body]);
  const document = Object.assign(new FakeTarget(), {
    body,
    head,
    documentElement: root,
    activeElement: body,
    createElement: (tag: string) => new FakeElement(tag),
    querySelector: (selector: string) => root.querySelector(selector),
    querySelectorAll: (selector: string) => root.querySelectorAll(selector),
  });
  const window = Object.assign(new FakeTarget(), {
    innerWidth: 1000,
    innerHeight: 800,
    CSS: { escape: (value: string) => value },
    getSelection: () => null,
    getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout: (run: () => void, delay: number) => globalThis.setTimeout(run, delay),
    clearTimeout: (id: any) => globalThis.clearTimeout(id),
    setInterval: (run: () => void, delay: number) => globalThis.setInterval(run, delay),
    clearInterval: (id: any) => globalThis.clearInterval(id),
    requestAnimationFrame: (run: () => void) => globalThis.setTimeout(run, 16),
    cancelAnimationFrame: (id: any) => globalThis.clearTimeout(id),
  });
  const scope = globalThis as any;
  scope.document = document;
  scope.window = window;
  scope.WheelEvent = class {
    readonly isTrusted = false;
    readonly type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
  return {
    document,
    window,
    body,
    uninstall() {
      delete scope.document;
      delete scope.window;
      delete scope.WheelEvent;
    },
  };
}

/** A split-view pane whose selected tab names `agentId`. */
export function pane(agentId: string, ...children: FakeElement[]): FakeElement {
  return new FakeElement("div", { "data-testid": `workspace-pane-${agentId}` }, [
    new FakeElement("div", { "data-testid": `workspace-tab-agent_${agentId}`, "aria-selected": "true" }),
    ...children,
  ]);
}

/** Lets pending promise callbacks run. `setImmediate` must not be mocked. */
export const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
