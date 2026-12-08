"use client"

import { NO_ACCOUNT, type PayingAccount } from "@fin-creador/schemas"
import { money } from "@/components/transactions/display"
import { SelectField } from "@/components/ui/field"

/**
 * "Paid from" on a buy and "Received in" on a sale (14.8b): an account, or none ("Already own
 * this" / "Don't add to any account"), with a grey line under it saying what that means.
 */
export function AccountChoice({
  label,
  accounts,
  value,
  error,
  onChange,
  noneLabel,
  noneHint,
  accountHint,
}: {
  label: string
  accounts: readonly PayingAccount[]
  value: string
  error?: string
  onChange: (value: string) => void
  noneLabel: string
  noneHint: string
  accountHint: string
}) {
  return (
    <SelectField
      name="accountId"
      label={label}
      value={value}
      error={error || undefined}
      hint={value === NO_ACCOUNT ? noneHint : accountHint}
      onChange={(e) => onChange(e.target.value)}
    >
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name} · {money(a.balanceMinor, a.currency)}
        </option>
      ))}
      {/* An edit linked to an account that is now archived keeps it unless another is chosen. */}
      {value !== NO_ACCOUNT && !accounts.some((a) => a.id === value) && <option value={value}>The account used before (archived)</option>}
      <option value={NO_ACCOUNT}>{noneLabel}</option>
    </SelectField>
  )
}
