import type { Metadata } from "next"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import { LogOut } from "lucide-react"
import { PROFILE_FORM_COLUMNS, loadExpenseCategories, profileFormValues, reauthMethod } from "@fin-creador/api"
import { countryOptions, currencyOptions, timeZoneOptions } from "@fin-creador/schemas"
import { setRomaDescriptionsAction, setRomaEnabledAction, updateProfileAction } from "@/app/(app)/settings/actions"
import { PageHeader } from "@/components/shell/app-shell"
import { LegalLinks } from "@/components/legal-links"
import { InstallSetting } from "@/components/pwa/install"
import { DeleteAccount } from "@/components/settings/delete-account"
import { ExpenseCategories } from "@/components/settings/expense-categories"
import { FeedbackForm } from "@/components/settings/feedback-form"
import { ImportPayeesSetting } from "@/components/settings/import-payees-setting"
import { ProfileForm } from "@/components/settings/profile-form"
import { ReplayTour, WelcomeOnSignIn } from "@/components/settings/replay-tour"
import { RomaConversationsSetting, RomaDescriptionsSetting, RomaSetting } from "@/components/settings/roma-setting"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardTitle } from "@/components/ui/card"
import { FormMessage } from "@/components/ui/field"
import { ROMA_DATA_NOTICE } from "@/lib/ai/wording"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = { title: "Settings" }

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Manage your profile, regional preferences, expense categories, Roma and statement import." />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent />
      </Suspense>
    </>
  )
}

async function SettingsContent() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect("/sign-in?next=%2Fsettings")

  const [{ data: profile, error }, categories, conversations] = await Promise.all([
    supabase.from("profiles").select(`${PROFILE_FORM_COLUMNS}, roma_enabled, roma_descriptions_ok_at, import_payees_ok_at, welcome_hidden_at`).eq("id", auth.user.id).maybeSingle(),
    loadExpenseCategories(supabase),
    supabase.from("ai_conversations").select("id", { count: "exact", head: true }),
  ])

  return (
    <div className="grid max-w-2xl gap-4">
      <Card>
        <CardTitle>Profile</CardTitle>
        <CardDescription className="mt-1">
          Country, currency and time zone decide how amounts are shown and where your days and
          months start.
        </CardDescription>
        {error || !profile ? (
          <FormMessage tone="error" className="mt-4">
            We couldn’t load your profile. Refresh the page to try again.
          </FormMessage>
        ) : (
          <ProfileForm
            action={updateProfileAction}
            defaults={profileFormValues(profile)}
            countries={countryOptions()}
            currencies={currencyOptions(profile.currency)}
            timeZones={timeZoneOptions(profile.time_zone)}
          />
        )}
      </Card>

      <Card>
        <CardTitle>Categories</CardTitle>
        <CardDescription className="mt-1">
          Expense categories for what you spend. Archived ones stay on past entries and can be
          restored. Income sources are on the Income page.
        </CardDescription>
        {categories.ok ? (
          <ExpenseCategories categories={categories.categories} />
        ) : (
          <FormMessage tone="error" className="mt-4">
            We couldn’t load your categories. Refresh the page to try again.
          </FormMessage>
        )}
      </Card>

      <Card>
        <CardTitle>Roma</CardTitle>
        <CardDescription className="mt-1">{ROMA_DATA_NOTICE}</CardDescription>
        {profile ? (
          <>
            <RomaSetting action={setRomaEnabledAction} enabled={profile.roma_enabled} />
            <LegalLinks className="mt-3" />
            {profile.roma_enabled && (
              <RomaDescriptionsSetting action={setRomaDescriptionsAction} allowedAt={profile.roma_descriptions_ok_at} timeZone={profile.time_zone} />
            )}
            {/* Shown while Roma is off too: turning her off keeps the conversations. */}
            <RomaConversationsSetting count={conversations.error ? null : (conversations.count ?? 0)} />
          </>
        ) : (
          <FormMessage tone="error" className="mt-4">
            We couldn’t load this setting. Refresh the page to try again.
          </FormMessage>
        )}
      </Card>

      <Card>
        <CardTitle>Statement import</CardTitle>
        <CardDescription className="mt-1">
          UPI statements are read on this device. Amounts, dates, account details and your name are never sent anywhere.
        </CardDescription>
        {profile ? (
          <ImportPayeesSetting allowedAt={profile.import_payees_ok_at} timeZone={profile.time_zone} />
        ) : (
          <FormMessage tone="error" className="mt-4">
            We couldn’t load this setting. Refresh the page to try again.
          </FormMessage>
        )}
      </Card>

      <Card>
        <CardTitle>Tour</CardTitle>
        <CardDescription className="mt-1">A quick look at what FinCreador does and where things are.</CardDescription>
        <div className="mt-5 grid gap-4">
          {profile ? (
            <WelcomeOnSignIn hiddenAt={profile.welcome_hidden_at} />
          ) : (
            <FormMessage tone="error">We couldn’t load this setting. Refresh the page to try again.</FormMessage>
          )}
          <div>
            <ReplayTour />
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle>Install the app</CardTitle>
        <CardDescription className="mt-1">Open FinCreador from your Home Screen or dock, like any other app.</CardDescription>
        <InstallSetting />
      </Card>

      <Card>
        <CardTitle>Send feedback</CardTitle>
        <CardDescription className="mt-1">Found a bug or have an idea? It goes straight to the person building FinCreador.</CardDescription>
        <FeedbackForm />
      </Card>

      <Card>
        <CardTitle>Terms and privacy</CardTitle>
        <CardDescription className="mt-1">How FinCreador handles your account and your data. Opens the FinCreador website.</CardDescription>
        <LegalLinks className="mt-4" />
      </Card>

      <Card>
        <CardTitle>Account</CardTitle>
        <CardDescription className="mt-1 [overflow-wrap:anywhere]">Signed in as {auth.user.email}</CardDescription>
        <div className="mt-5 flex flex-wrap gap-2">
          <form method="post" action="/auth/sign-out">
            {/* Works offline too (components/pwa/sign-out-guard.tsx). */}
            <Button type="submit" variant="secondary" availableOffline>
              <LogOut aria-hidden="true" />
              Sign out
            </Button>
          </form>
          <DeleteAccount email={auth.user.email ?? ""} reauth={reauthMethod(auth.user)} />
        </div>
      </Card>
    </div>
  )
}

function SettingsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading settings" className="grid max-w-2xl gap-4">
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="grid gap-4">
          <span className="h-5 w-32 rounded bg-canvas" />
          <span className="h-4 w-3/4 rounded bg-canvas" />
          <span className="h-11 w-full rounded-lg bg-canvas" />
        </Card>
      ))}
    </div>
  )
}
