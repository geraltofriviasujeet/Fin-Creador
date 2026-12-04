import AsyncStorage from "@react-native-async-storage/async-storage";
import { tutorialSeenKey } from "./tutorial";

// The tutorial's "seen" flag on this device (14.0c). Not sensitive: only "1" under a key with
// the user's ID. A read that fails counts as seen, so the tutorial never traps anyone.

export async function tutorialSeen(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(tutorialSeenKey(userId))) !== null;
  } catch {
    return true;
  }
}

export async function markTutorialSeen(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(tutorialSeenKey(userId), "1");
  } catch {
    // Shown again next time at worst.
  }
}
