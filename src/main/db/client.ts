import { Database, type SQLQueryBindings, type Statement } from 'bun:sqlite'
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite'
import { MIGRATIONS } from './migrations'
import * as schema from './schema'

export type Db = BunSQLiteDatabase<typeof schema>

type Params = SQLQueryBindings[]

/**
 * A prepared statement with the better-sqlite3 surface the services use (`get`, `all`, `run`,
 * `pluck`). bun:sqlite answers a missing row with null; this keeps better-sqlite3's undefined.
 */
export class SqliteStatement {
  constructor(
    private readonly stmt: Statement,
    private readonly plucked = false,
  ) {}

  /** Rows come back as their first column only. */
  pluck(): SqliteStatement {
    return new SqliteStatement(this.stmt, true)
  }

  get(...params: Params): unknown {
    if (this.plucked) return this.stmt.values(...params)[0]?.[0]
    return this.stmt.get(...params) ?? undefined
  }

  all(...params: Params): unknown[] {
    if (this.plucked) return this.stmt.values(...params).map((row) => row[0])
    return this.stmt.all(...params)
  }

  run(...params: Params): { changes: number; lastInsertRowid: number | bigint } {
    return this.stmt.run(...params)
  }
}

/** The raw connection (pragmas, FTS and hand-written SQL), shaped like better-sqlite3's. */
export class SqliteConnection {
  private closed = false

  constructor(readonly raw: Database) {}

  /** False once closed (better-sqlite3's `open`). */
  get open(): boolean {
    return !this.closed
  }

  /** Statements are cached per SQL text by bun:sqlite (`query`), so the set stays small. */
  prepare(sql: string): SqliteStatement {
    return new SqliteStatement(this.raw.query(sql))
  }

  exec(sql: string): void {
    this.raw.run(sql)
  }

  transaction<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    return this.raw.transaction(fn) as unknown as (...args: A) => R
  }

  /** `pragma('x = y')` sets; `pragma('x')` reads rows, or the single value with `simple`. */
  pragma(source: string, options: { simple?: boolean } = {}): unknown {
    if (source.includes('=')) {
      this.raw.run(`PRAGMA ${source}`)
      return undefined
    }
    const stmt = this.raw.prepare(`PRAGMA ${source}`)
    return options.simple ? stmt.values()[0]?.[0] : stmt.all()
  }

  /**
   * Closes for real. SQLite keeps the file open while any statement is alive (Windows then
   * refuses to delete or move the vault), so cached statements are finalized and Drizzle's
   * are collected first.
   */
  close(): void {
    if (this.closed) return
    this.closed = true
    Bun.gc(true)
    this.raw.close(false)
  }
}

export interface DbHandle {
  /** The raw connection, for pragmas, FTS and hand-written SQL. */
  sqlite: SqliteConnection
  /** The typed Drizzle query layer. */
  db: Db
  close(): void
}

/** Opens a raw connection; `strict` lets named parameters bind from plain object keys. */
export function connect(file: string): SqliteConnection {
  return new SqliteConnection(new Database(file, { create: true, strict: true }))
}

/**
 * Applies every migration newer than the DB's `user_version`, each in its own transaction.
 * Returns how many were applied.
 */
export function migrate(sqlite: SqliteConnection): number {
  const current = sqlite.pragma('user_version', { simple: true }) as number
  if (current > MIGRATIONS.length) {
    throw new Error(
      `This vault was created by a newer version of Sprawl (schema ${current}, this app knows ${MIGRATIONS.length}).`,
    )
  }
  const pending = MIGRATIONS.slice(current)
  pending.forEach((migration, i) => {
    sqlite.transaction(() => {
      sqlite.exec(migration.sql)
      sqlite.pragma(`user_version = ${current + i + 1}`)
    })()
  })
  return pending.length
}

/**
 * Opens (or creates) a SQLite database with the pragmas from ARCHITECTURE §3 and migrates it.
 * Pass ':memory:' for tests.
 */
export function openDatabase(file: string): DbHandle {
  const sqlite = connect(file)
  try {
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('foreign_keys = ON')
    sqlite.pragma('synchronous = NORMAL')
    migrate(sqlite)
  } catch (err) {
    sqlite.close()
    throw err
  }
  return {
    sqlite,
    db: drizzle(sqlite.raw, { schema }),
    close: () => sqlite.close(),
  }
}
