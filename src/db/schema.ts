import { bigint, jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

export type LinkoraState = {
  user: string | null;
  users: Record<string, unknown>[];
  projects: Record<string, unknown>[];
  settings: Record<string, unknown>;
  [key: string]: unknown;
};

// Each browser gets an isolated copy of the upstream demonstration workspace.
// These sessions are not production college accounts or email verification.
export const linkoraSessions = pgTable("linkora_preview_sessions", {
  id: uuid("id").primaryKey(),
  state: jsonb("state").$type<LinkoraState>().notNull(),
  revision: bigint("revision", { mode: "number" }).notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
