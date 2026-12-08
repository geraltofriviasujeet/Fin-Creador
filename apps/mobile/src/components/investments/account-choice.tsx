import { money } from "@fin-creador/api";
import { NO_ACCOUNT, type PayingAccount } from "@fin-creador/schemas";
import { SelectField } from "@/components/select-field";

/**
 * "Paid from" on a buy and "Received in" on a sale (14.8b), as on the web
 * (apps/web/components/investments/account-choice.tsx): an account, or none ("Already own this" /
 * "Don't add to any account"), with a grey line under it saying what that means.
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
  label: string;
  accounts: readonly PayingAccount[];
  value: string;
  error?: string;
  onChange: (value: string) => void;
  noneLabel: string;
  noneHint: string;
  accountHint: string;
}) {
  const options = accounts.map((a) => ({ value: a.id, label: `${a.name} · ${money(a.balanceMinor, a.currency)}` }));
  // An edit linked to an account that is now archived keeps it unless another is chosen.
  if (value !== NO_ACCOUNT && !accounts.some((a) => a.id === value)) options.push({ value, label: "The account used before (archived)" });
  options.push({ value: NO_ACCOUNT, label: noneLabel });
  return (
    <SelectField
      label={label}
      value={value}
      options={options}
      onChange={onChange}
      error={error}
      hint={value === NO_ACCOUNT ? noneHint : accountHint}
      searchPlaceholder="Search accounts"
    />
  );
}
