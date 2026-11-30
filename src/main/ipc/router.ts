import type { MainEventName, MainEvents } from '@shared/api'
import type { WireEvent } from '@shared/wire'

/** Which of Sprawl's two pages made a call (the server knows it from the caller's token). */
export type WindowKind = 'main' | 'capture'

export interface Caller {
  window: WindowKind
}

export type Handler = (input: unknown, caller: Caller) => unknown

/** Thrown for a channel nobody registered. */
export class UnknownChannelError extends Error {
  constructor(channel: string) {
    super(`Unknown channel: ${channel}`)
    this.name = 'UnknownChannelError'
  }
}

/**
 * Every `window.sprawl` method by channel (ARCHITECTURE §5). Transport-free: the HTTP server
 * (`server.ts`) feeds it calls, and unit tests can call it directly.
 */
export class IpcRouter {
  private readonly handlers = new Map<string, Handler>()

  handle(channel: string, fn: Handler): void {
    if (this.handlers.has(channel)) throw new Error(`Channel registered twice: ${channel}`)
    this.handlers.set(channel, fn)
  }

  has(channel: string): boolean {
    return this.handlers.has(channel)
  }

  async call(channel: string, input: unknown, caller: Caller): Promise<unknown> {
    const fn = this.handlers.get(channel)
    if (!fn) throw new UnknownChannelError(channel)
    return await fn(input, caller)
  }
}

type Sink = (target: WindowKind | 'all', event: WireEvent) => void
const sinks = new Set<Sink>()

/** The server registers here to push events to the pages' sockets. Returns an unsubscribe. */
export function onEvent(sink: Sink): () => void {
  sinks.add(sink)
  return () => void sinks.delete(sink)
}

/** Sends a main event to one page. */
export function sendTo<E extends MainEventName>(
  target: WindowKind,
  event: E,
  payload: MainEvents[E],
): void {
  for (const sink of sinks) sink(target, { event, payload })
}

/** Sends a main event to every page. */
export function broadcast<E extends MainEventName>(event: E, payload: MainEvents[E]): void {
  for (const sink of sinks) sink('all', { event, payload })
}
