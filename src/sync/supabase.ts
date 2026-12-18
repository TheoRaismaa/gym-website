import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SyncedRow, TableName } from '../domain/types';
import { RejectedError, type Remote } from './engine';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Where the login is stored. The app reads it to tell "offline" from "signed out". */
export const AUTH_KEY = 'gym-auth';

/** null until .env.local is filled in. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key, { auth: { storageKey: AUTH_KEY } }) : null;

export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  return {
    async push(table: TableName, rows: SyncedRow[]) {
      // seq belongs to the server. user_id is checked there against the login, not trusted.
      const payload = rows.map(({ seq: _seq, ...row }) => ({ ...row, user_id: userId }));
      const { error, status } = await client.from(table).upsert(payload, { onConflict: 'user_id,id' });
      if (error) throw toError(error.message, status, error.code);
    },
    async pull(table: TableName, after: number, limit: number) {
      const { data, error, status } = await client
        .from(table)
        .select('*')
        // The database already limits this to whoever is logged in. If another tab has switched
        // account meanwhile, this makes sure their rows can't end up in this account's storage.
        .eq('user_id', userId)
        .gt('seq', after)
        .order('seq')
        .limit(limit);
      if (error) throw toError(error.message, status, error.code);
      return data.map(({ user_id: _user, ...row }) => row as SyncedRow);
    },
  };
}

/**
 * Only a constraint or bad-value refusal (SQL classes 22 and 23) is about the row itself.
 * Everything else, such as no network, an expired login or a paused project, is worth retrying.
 */
function toError(message: string, status: number, code?: string): Error {
  return status >= 400 && status < 500 && /^2[23]/.test(code ?? '') ? new RejectedError(message) : new Error(message);
}
