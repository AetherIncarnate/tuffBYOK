"use client";

import { useEffect, useState } from "react";
import {
  AVATAR_CHANGED_EVENT,
  loadAvatarRecord,
  resolveAvatarUrl,
  userDisplayName,
  type AvatarRecord,
} from "./profile";
import { useSupabaseUser } from "./useSupabaseUser";

/** Signed-in user plus derived profile fields (display name, avatar),
 *  kept reactive to both Supabase auth changes and local avatar edits. */
export function useProfile() {
  const { user, loading } = useSupabaseUser();
  const [avatarRecord, setAvatarRecord] = useState<AvatarRecord | null>(null);

  useEffect(() => {
    setAvatarRecord(loadAvatarRecord());
    const onChange = () => setAvatarRecord(loadAvatarRecord());
    window.addEventListener(AVATAR_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(AVATAR_CHANGED_EVENT, onChange);
  }, []);

  return {
    user,
    loading,
    displayName: userDisplayName(user),
    avatarUrl: resolveAvatarUrl(user, avatarRecord),
  };
}
