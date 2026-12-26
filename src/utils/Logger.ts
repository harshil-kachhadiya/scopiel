type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogEntry {
  level:     LogLevel
  module:    string
  message:   string
  data?:     unknown
  timestamp: string
}

type SupabaseSink = (entry: LogEntry) => void

let _supabaseSink: SupabaseSink | null = null

export function registerSupabaseSink(fn: SupabaseSink): void {
  _supabaseSink = fn
}

class Logger {
  private readonly isDev = import.meta.env.DEV
  private logs: LogEntry[] = []
  private readonly maxLogs = 200

  private record(level: LogLevel, module: string, message: string, data?: unknown): void {
    const entry: LogEntry = { level, module, message, data, timestamp: new Date().toISOString() }

    this.logs.push(entry)
    if (this.logs.length > this.maxLogs) this.logs.shift()

    // Pipe errors to Supabase (fire-and-forget)
    if (level === 'error' && _supabaseSink) {
      try { _supabaseSink(entry) } catch { /* never throw from logger */ }
    }

    if (!this.isDev && level !== 'error') return

    const styles: Record<LogLevel, string> = {
      debug: 'color:#888',
      info:  'color:#60a5fa',
      warn:  'color:#fbbf24',
      error: 'color:#f87171;font-weight:700',
    }
    const prefix = `%c[Startnook:${module}]`
    if (data !== undefined) {
      console[level === 'debug' ? 'log' : level](prefix, styles[level], message, data)
    } else {
      console[level === 'debug' ? 'log' : level](prefix, styles[level], message)
    }
  }

  debug(module: string, message: string, data?: unknown): void { this.record('debug', module, message, data) }
  info (module: string, message: string, data?: unknown): void { this.record('info',  module, message, data) }
  warn (module: string, message: string, data?: unknown): void { this.record('warn',  module, message, data) }
  error(module: string, message: string, data?: unknown): void { this.record('error', module, message, data) }

  getLogs():   LogEntry[] { return [...this.logs] }
  getErrors(): LogEntry[] { return this.logs.filter(l => l.level === 'error') }
  clearLogs(): void       { this.logs = [] }
}

export const logger = new Logger()
