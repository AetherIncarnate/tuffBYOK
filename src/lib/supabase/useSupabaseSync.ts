"use client";

import { useEffect } from "react";
import { startSupabaseSync } from "./sync";
import { useSupabaseUser } from "./useSupabaseUser";

/** Keeps the signed-in user's data synced to Supabase (see ./sync.ts).
 *  Inactive while signed out; restarts cleanly on account switch. */
export function useSupabaseSync() {
  const { user } = useSupabaseUser();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    return startSupabaseSync(userId);
  }, [userId]);
}
