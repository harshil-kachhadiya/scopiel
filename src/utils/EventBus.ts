import type { EventMap } from '@/types'

type Payload<K extends keyof EventMap> = EventMap[K]
type Handler<K extends keyof EventMap> = Payload<K> extends void
  ? () => void
  : (payload: Payload<K>) => void

class EventBus {
  private readonly listeners = new Map<keyof EventMap, Set<Function>>()

  on<K extends keyof EventMap>(event: K, handler: Handler<K>): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set())
    this.listeners.get(event)!.add(handler)
    return () => this.off(event, handler)
  }

  off<K extends keyof EventMap>(event: K, handler: Handler<K>): void {
    this.listeners.get(event)?.delete(handler)
  }

  emit<K extends keyof EventMap>(
    event: K,
    ...args: Payload<K> extends void ? [] : [Payload<K>]
  ): void {
    this.listeners.get(event)?.forEach((h) => (h as Function)(...args))
  }

  once<K extends keyof EventMap>(event: K, handler: Handler<K>): () => void {
    const off = this.on(event, ((...args: unknown[]) => {
      off()
      ;(handler as Function)(...args)
    }) as Handler<K>)
    return off
  }
}

export const eventBus = new EventBus()
