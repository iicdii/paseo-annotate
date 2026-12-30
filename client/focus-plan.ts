/**
 * When to tell the daemon which agent is on screen. Pure apart from the `send`
 * it is given, so it runs under `node --test` with a virtual clock.
 *
 * The caller reports once a second and after clicks, Enter and tab switches.
 * Most of those must not reach the daemon: an unchanged agent is only renewed,
 * and a refused or failed request waits, whichever agent comes next.
 */

/** Renewal of an unchanged agent, below the daemon's five-minute expiry. */
export const RENEW_MS = 240_000;
/** Wait after the daemon refused the caller. Permissions rarely change. */
export const DENIED_COOLDOWN_MS = 60_000;
/** Waits after other failures: doubled each time, up to the limit. */
export const RETRY_MIN_MS = 2_000;
export const RETRY_MAX_MS = 30_000;
/** A request unanswered for this long is lost. The SDK gives up after 60 seconds. */
export const REQUEST_LIMIT_MS = 65_000;

export interface FocusReporter {
  /** The agent on screen now, or null when there is none. */
  report(agentId: string | null): void;
  /** Sends nothing more and ignores answers still under way. */
  dispose(): void;
}

/** The daemon's permission gate, by code: the class and the wording differ between releases. */
export function isAccessDenied(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === "access_denied";
}

export function retryDelay(failures: number): number {
  return Math.min(RETRY_MIN_MS * 2 ** (failures - 1), RETRY_MAX_MS);
}

export function createFocusReporter(
  send: (agentId: string | null) => Promise<unknown>,
  now: () => number = () => Date.now(),
): FocusReporter {
  // What the daemon holds; undefined when a failed request may or may not have arrived.
  let known: string | null | undefined = null;
  let knownAt = 0;
  let retryAt = 0;
  let failures = 0;
  /** When the open request was sent, or null when none is open. */
  let openSince: number | null = null;
  /** Only the answer to the latest request counts. */
  let generation = 0;
  let disposed = false;

  const fail = (error: unknown) => {
    openSince = null;
    if (isAccessDenied(error)) {
      failures = 0;
      retryAt = now() + DENIED_COOLDOWN_MS;
      return;
    }
    known = undefined;
    failures += 1;
    retryAt = now() + retryDelay(failures);
  };

  const request = async (agentId: string | null) => {
    const mine = ++generation;
    const sentAt = now();
    openSince = sentAt;
    try {
      await send(agentId);
    } catch (error) {
      if (mine === generation) fail(error);
      return;
    }
    if (mine !== generation) return;
    openSince = null;
    failures = 0;
    retryAt = 0;
    known = agentId;
    knownAt = sentAt;
  };

  return {
    report(agentId) {
      if (disposed) return;
      if (openSince !== null) {
        if (now() - openSince < REQUEST_LIMIT_MS) return;
        generation += 1;
        fail(null);
      }
      if (now() < retryAt) return;
      if (agentId === known && (agentId === null || now() - knownAt < RENEW_MS)) return;
      void request(agentId);
    },
    dispose() {
      disposed = true;
      generation += 1;
    },
  };
}
