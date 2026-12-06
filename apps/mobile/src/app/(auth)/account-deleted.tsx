import { useRouter } from "expo-router";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/button";

// Shown once after account deletion (14.2): the account, its data and this phone's copy are gone.

export default function AccountDeletedScreen() {
  const router = useRouter();
  return (
    <AuthShell
      title="Your account is deleted"
      description="Your FinCreador account and all its data have been deleted, and this phone has been cleared. Thank you for trying FinCreador."
    >
      <Button label="Back to sign in" fullWidth onPress={() => router.replace("/sign-in")} />
    </AuthShell>
  );
}
