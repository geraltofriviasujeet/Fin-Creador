import AsyncStorage from "@react-native-async-storage/async-storage";
import { notedOn } from "./app-open-memory";
import { signOut } from "./auth-actions";
import { isOwnedAsyncKey } from "./local-keys";
import { takeRomaHandOver } from "./roma-handover";
import { forgetRomaPlans } from "./roma-plan-handover";
import { cancelReminders } from "./reminders-store";
import { forgetSessionKey } from "./session-storage";

// After the account is deleted (14.2): sign this device out and delete everything FinCreador
// keeps on it (the list is lib/local-keys.ts, app lock settings included: they go with the
// "fincreador." keys, reminder settings too). Each step runs even if an earlier one failed.
// Scheduled reminders (14.7) are cancelled by signOut and again here.

let deleted = false;

/** Set just before the wipe; the sign-in screen shows "Your account is deleted" once. */
export function takeAccountDeleted(): boolean {
  const d = deleted;
  deleted = false;
  return d;
}

export async function wipeAfterAccountDeletion(): Promise<void> {
  deleted = true;
  const steps: (() => Promise<unknown>)[] = [
    signOut, // the router leaves the app when the session ends
    cancelReminders,
    async () => {
      const keys = (await AsyncStorage.getAllKeys()).filter(isOwnedAsyncKey);
      if (keys.length) await AsyncStorage.multiRemove(keys);
    },
    forgetSessionKey,
    async () => {
      notedOn.clear();
      takeRomaHandOver();
      forgetRomaPlans();
    },
  ];
  for (const step of steps) await step().catch(() => undefined);
}
