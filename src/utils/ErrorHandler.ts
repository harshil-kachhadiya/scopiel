import { logger } from './Logger'

type ErrorSeverity = 'silent' | 'toast' | 'fatal'

interface ErrorContext {
  module?: string
  action?: string
  data?: unknown
}

// Imported lazily to avoid circular dep (ToastManager → ErrorHandler → ToastManager)
let _showToast: ((msg: string, type: 'error') => void) | null = null

export function registerToastFn(fn: (msg: string, type: 'error') => void): void {
  _showToast = fn
}

class ErrorHandler {
  init(): void {
    window.addEventListener('error', (event) => {
      this.handle(event.error, { module: 'global', action: 'uncaught' }, 'toast')
    })

    window.addEventListener('unhandledrejection', (event) => {
      this.handle(event.reason, { module: 'global', action: 'unhandledRejection' }, 'toast')
      event.preventDefault()
    })
  }

  handle(
    error: unknown,
    context: ErrorContext = {},
    severity: ErrorSeverity = 'toast',
  ): void {
    const err = error instanceof Error ? error : new Error(String(error))
    const module = context.module ?? 'unknown'

    logger.error(module, err.message, {
      stack: err.stack,
      action: context.action,
      data: context.data,
    })

    if (severity === 'fatal') {
      _showToast?.('Something went wrong. Please reload the tab.', 'error')
    } else if (severity === 'toast') {
      _showToast?.(this.toUserMessage(err), 'error')
    }
  }

  private toUserMessage(err: Error): string {
    const msg = err.message.toLowerCase()
    if (msg.includes('network') || msg.includes('fetch')) return 'Connection issue — check your network.'
    if (msg.includes('auth') || msg.includes('session'))  return 'Session expired — please sign in again.'
    if (msg.includes('permission'))                        return 'Permission denied — check extension settings.'
    return "Something didn't work as expected. Try again."
  }
}

export const errorHandler = new ErrorHandler()
