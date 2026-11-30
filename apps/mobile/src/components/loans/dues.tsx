import {
  type BorrowingItem,
  type CardItem,
  type LoansView,
  type StatutoryItem,
  type WriteResult,
  fullDate,
  money,
  setBorrowingArchived,
  setCardArchived,
  setStatutoryDueArchived,
} from "@fin-creador/api";
import { useRouter } from "expo-router";
import { ChevronDown, ChevronUp, Plus } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, ProgressBar, SectionHeader, Tag } from "@/components/ds";
import { useToast } from "@/components/toast";
import {
  borrowingDueText,
  borrowingSubtitle,
  borrowingTag,
  cardSubtitle,
  cardTag,
  limitLevelText,
  limitUsedText,
  paymentLine,
  returnPlanText,
  statutorySubtitle,
  statutoryTag,
  vehicleLabel,
} from "@/lib/dues-text";
import { NETWORK_ERROR } from "@/lib/income-store";
import { borrowingSheet, cardSheet, duePaySheet, statutorySheet } from "@/lib/loans-data";
import { getSupabase } from "@/lib/supabase";
import { explainFailure } from "@/lib/use-save";
import { dsText, fontFamily, fontSize, mobile, spacing } from "@/theme";
import { LOANS_WEB_PATH, LoanCard, OpenOnWebSheet } from "./parts";

// Card dues, money borrowed, and tax and other statutory dues on Loans & liabilities (13c PR 5;
// grouped as the web's boxes in 13e PR 3). The web's
// "Short-term & operational liabilities" and "Statutory & legal liabilities" boxes
// (apps/web/components/cards/short-term.tsx, components/statutory/statutory.tsx): the same
// views (buildShortTermView, buildStatutoryView) and wording. Each row opens its details with a
// tap: facts, Will pay later, Edit, Archive, Delete, statements and payments (Edit, Void). Every
// payment goes through the one Pay sheet. Names only: never card, challan or account numbers.

const NOT_IN_TOTAL = "Not in Total available";
const NOTHING_DEDUCTED = "Nothing is deducted until you confirm Paid.";

/** Restore from Archived, in place (as Loans): toast, then the list reads again. */
function useRestore(refresh: () => Promise<void>) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function restore(write: () => Promise<WriteResult>) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await explainFailure(await write());
      if (r.status === "success") await refresh();
      toast.show(r.message);
    } catch {
      toast.show(NETWORK_ERROR);
    } finally {
      setBusy(false);
    }
  }
  return { busy, restore };
}

// ---------------------------------------------------------------------------
// Short-term & operational liabilities: credit cards, card EMIs, borrowed from people
// ---------------------------------------------------------------------------

/** The web's Short-term & operational box (13e PR 3): one section, Credit cards, Card EMIs, Borrowed from people. */
export function ShortTermSection({ view, refresh }: { view: LoansView; refresh: () => Promise<void> }) {
  const router = useRouter();
  const st = view.shortTerm;
  const [web, setWeb] = useState<string | null>(null);
  if (!st) return null;
  const empty = st.cards.length === 0 && st.borrowings.length === 0 && st.cardEmis.length === 0;
  return (
    <View testID="short-term" style={styles.section}>
      <SectionHeader title="Short-term & operational liabilities" />
      <Text style={[dsText.caption, styles.num]}>{empty ? NOT_IN_TOTAL : `Owed ${money(st.totalOwedMinor, view.currency)} · ${NOT_IN_TOTAL}`}</Text>
      <View style={styles.rowActions}>
        <Button label="Add card" variant="secondary" icon={Plus} onPress={() => router.push(cardSheet("add"))} />
        <Button label="Add borrowing" variant="secondary" icon={Plus} onPress={() => router.push(borrowingSheet("add"))} />
      </View>
      {empty ? (
        <Card>
          <Text style={dsText.bodyStrong}>No cards or borrowing yet</Text>
          <Text style={dsText.caption}>
            Add a credit card to track what you owe, its bills and limit, or money you borrowed from friends, family or others. Card EMIs you add as loans show here too.
          </Text>
        </Card>
      ) : null}
      {st.cards.length > 0 ? (
        <Group testID="card-dues" title="Credit cards">
          {st.cards.map((c) => (
            <CreditCard key={c.card.id} item={c} onImport={() => setWeb(c.card.id)} />
          ))}
        </Group>
      ) : null}
      {st.cardEmis.length > 0 ? (
        <Group testID="card-emis" title="Card EMIs">
          {st.cardEmis.map((l) => (
            <LoanCard key={l.loan.id} item={l} today={view.today} />
          ))}
        </Group>
      ) : null}
      {st.borrowings.length > 0 ? (
        <Group testID="money-borrowed" title="Borrowed from people">
          {st.borrowings.map((b) => (
            <Borrowing key={b.borrowing.id} item={b} />
          ))}
        </Group>
      ) : null}
      <Archived
        label="cards"
        items={st.archivedCards.map((c) => ({ id: c.card.id, name: c.name, detail: `Owed ${money(c.owedMinor, c.card.currency)}` }))}
        onRestore={(id) => setCardArchived(getSupabase(), { cardId: id, archived: false })}
        refresh={refresh}
      />
      <Archived
        label="borrowing"
        items={st.archivedBorrowings.map((b) => ({ id: b.borrowing.id, name: b.name, detail: `Borrowed ${money(b.borrowing.borrowedMinor, b.borrowing.currency)}` }))}
        onRestore={(id) => setBorrowingArchived(getSupabase(), { borrowingId: id, archived: false })}
        refresh={refresh}
      />
      <OpenOnWebSheet
        visible={web !== null}
        onClose={() => setWeb(null)}
        title="Import PDF"
        heading="Card statement import is on the web for now"
        body="Upload your card statement PDF on the FinCreador website. It is read in your browser; ticked lines are saved as card expenses and the statement's figures fill Enter statement."
        path={web ? `${LOANS_WEB_PATH}/import?card=${encodeURIComponent(web)}` : LOANS_WEB_PATH}
      />
    </View>
  );
}

/** A titled group inside a section (the web box's h3). */
function Group({ testID, title, children }: { testID: string; title: string; children: ReactNode }) {
  return (
    <View testID={testID} style={styles.group}>
      <Text accessibilityRole="header" style={styles.groupTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function CreditCard({ item, onImport }: { item: CardItem; onImport: () => void }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const { card, latestBill } = item;
  const c = card.currency;
  const tag = cardTag(item);
  const level = limitLevelText(item);
  const zero = item.owedMinor === 0 && item.creditMinor === 0;
  return (
    <Card>
      <Head title={item.name} subtitle={cardSubtitle(item)} tag={tag} expanded={expanded} onToggle={() => setExpanded((e) => !e)} hint="Shows statements, payments, Edit and Archive" />
      <View style={styles.figures}>
        <Figure label="Owed" value={money(item.owedMinor, c)} sub={item.creditMinor > 0 ? `${money(item.creditMinor, c)} in credit` : undefined} strong />
        <Figure label="Latest bill" value={latestBill ? money(latestBill.amountDueMinor, c) : "No bill yet"} sub={latestBill ? `due ${fullDate(latestBill.dueDate)}` : undefined} right />
      </View>
      <View style={styles.bar}>
        <ProgressBar value={Math.min(item.utilisation.bps / 10_000, 1)} label={`${item.name}: ${limitUsedText(item)} used`} warnAt={item.utilisation.level === "ok" ? null : 0} />
        <View style={styles.titleRow}>
          <Text style={[dsText.caption, styles.flex]}>{limitUsedText(item)} limit used</Text>
          {level ? <Text style={[styles.level, item.utilisation.level === "over" && styles.danger]}>{level}</Text> : null}
        </View>
      </View>
      {item.statementToAdd ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>
            Add your {item.name} statement of {fullDate(item.statementToAdd)}.
          </Text>
        </View>
      ) : null}
      <View style={styles.rowActions}>
        {item.owedMinor > 0 ? <Button label="Pay" size="small" accessibilityLabel={`Pay ${item.name}`} onPress={() => router.push(duePaySheet("card", "pay", card.id))} /> : null}
        <Button label="Statement" variant="secondary" size="small" accessibilityLabel={`Enter statement for ${item.name}`} onPress={() => router.push(cardSheet("statement", card.id))} />
        <Button label="Import PDF" variant="secondary" size="small" accessibilityLabel={`Import a statement PDF for ${item.name}`} onPress={onImport} />
      </View>
      {expanded ? (
        <View style={styles.detail}>
          <View style={styles.facts}>
            <Fact label="Issuer" value={card.issuer} />
            <Fact label="Statement day" value={String(card.statementDay)} />
            <Fact label="Due day" value={String(card.dueDay)} />
            <Fact label="Tracking since" value={fullDate(card.trackingStartedOn)} />
          </View>
          {item.pendingBill?.plannedOn ? (
            <Text style={dsText.caption}>
              Bill planned for {fullDate(item.pendingBill.plannedOn)}
              {item.pendingBill.plannedAccountName ? ` from ${item.pendingBill.plannedAccountName}` : ""}.
            </Text>
          ) : null}
          <View style={styles.rowActions}>
            {item.pendingBill ? (
              <Button label="Will pay later" variant="secondary" size="small" accessibilityLabel={`Will pay the ${item.name} bill later`} onPress={() => router.push(duePaySheet("card", "later", card.id))} />
            ) : null}
            <Button label="Edit" variant="secondary" size="small" accessibilityLabel={`Edit ${item.name}`} onPress={() => router.push(cardSheet("edit", card.id))} />
            {zero ? <Button label="Archive" variant="secondary" size="small" accessibilityLabel={`Archive ${item.name}`} onPress={() => router.push(cardSheet("archive", card.id))} /> : null}
            {!item.hasHistory ? <Button label="Delete" variant="secondary" size="small" accessibilityLabel={`Delete ${item.name}`} onPress={() => router.push(cardSheet("delete", card.id))} /> : null}
          </View>
          {zero ? null : <Text style={dsText.caption}>Archive once the balance is zero.</Text>}
          {item.statements.length > 0 ? (
            <List title="Statements">
              {item.statements.map((s, i) => (
                <Line key={s.id} first={i === 0}>
                  <Text style={[dsText.body, styles.flex, styles.num]}>
                    <Text style={dsText.bodyStrong}>{fullDate(s.statementDate)}</Text> · total {money(s.totalMinor, c)}
                    {s.emiIncludedMinor > 0 ? ` · EMIs ${money(s.emiIncludedMinor, c)}` : ""}
                    {s.differenceMinor > 0 ? ` · difference recorded ${money(s.differenceMinor, c)}` : ""}
                  </Text>
                  {s.deletable ? (
                    <Button
                      label="Delete"
                      variant="secondary"
                      size="small"
                      accessibilityLabel={`Delete the statement of ${fullDate(s.statementDate)}`}
                      onPress={() => router.push(cardSheet("deleteStatement", card.id, s.id))}
                    />
                  ) : null}
                </Line>
              ))}
            </List>
          ) : null}
          {item.payments.length > 0 ? (
            <List title="Payments">
              {item.payments.map((p, i) => (
                <Line key={p.id} first={i === 0}>
                  <Text style={[dsText.body, styles.flex, styles.num]}>{paymentLine(p, c)}</Text>
                  <PaymentActions date={p.paidOn} onEdit={() => router.push(duePaySheet("card", "edit", card.id, { payment: p.id }))} onVoid={() => router.push(duePaySheet("card", "void", card.id, { payment: p.id }))} />
                </Line>
              ))}
            </List>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function Borrowing({ item }: { item: BorrowingItem }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const { borrowing: b, due } = item;
  const c = b.currency;
  const pending = due?.status === "pending" ? due : null;
  const instalments = b.returnPlan === "instalments";
  const id = b.id;
  return (
    <Card>
      <Head title={item.name} subtitle={borrowingSubtitle(b)} tag={borrowingTag(item)} expanded={expanded} onToggle={() => setExpanded((e) => !e)} hint="Shows the return plan, payments, Edit and Archive" />
      <View style={styles.figures}>
        <Figure label="Still owed" value={money(item.owedMinor, c)} sub={`of ${money(b.borrowedMinor, c)}`} strong />
        <Figure label="Due" value={borrowingDueText(item)} right small />
      </View>
      {!b.relationship ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>Say who {item.name} is to you and what it was for.</Text>
          <View style={styles.start}>
            <Button label="Add details" variant="secondary" size="small" accessibilityLabel={`Add details for ${item.name}`} onPress={() => router.push(borrowingSheet("details", id))} />
          </View>
        </View>
      ) : null}
      {item.owedMinor > 0 ? (
        <View style={styles.start}>
          <Button label="Repay" size="small" accessibilityLabel={`Repay ${item.name}`} onPress={() => router.push(duePaySheet("borrowing", "pay", id, pending ? { due: pending.id } : {}))} />
        </View>
      ) : null}
      {expanded ? (
        <View style={styles.detail}>
          <View style={styles.facts}>
            <Fact label="Borrowed" value={money(b.borrowedMinor, c)} />
            <Fact
              label="To return"
              value={money(b.amountToReturnMinor, c)}
              sub={b.amountToReturnMinor > b.borrowedMinor ? `interest ${money(b.amountToReturnMinor - b.borrowedMinor, c)}` : undefined}
            />
            <Fact label="Repaid" value={money(item.repaidMinor, c)} />
            <Fact label="Received" value={b.receivedOn ? `${fullDate(b.receivedOn)}${item.receiptAccountName ? ` into ${item.receiptAccountName}` : ""}` : "Earlier (not recorded)"} />
          </View>
          <Text style={dsText.caption}>
            {returnPlanText(b)}
            {due?.payFromAccountName ? ` · from ${due.payFromAccountName}` : ""}. {NOTHING_DEDUCTED}
          </Text>
          {item.dues.length > 0 ? (
            <List title={instalments ? "Instalments" : "Return"}>
              {item.dues.map((d, i) => (
                <View key={d.id} style={[styles.dueLine, i > 0 && styles.divider]}>
                  <Text style={[dsText.body, styles.num]}>
                    <Text style={dsText.bodyStrong}>{fullDate(d.dueDate)}</Text> · {money(d.amountDueMinor, c)}
                    {d.interestMinor > 0 ? ` (interest ${money(d.interestMinor, c)})` : ""}
                    {d.status === "pending" && d.remainingMinor < d.amountDueMinor ? ` · ${money(d.remainingMinor, c)} left` : ""}
                    {d.plannedOn && d.status === "pending" ? ` · planned ${fullDate(d.plannedOn)}${d.plannedAccountName ? ` from ${d.plannedAccountName}` : ""}` : ""}
                  </Text>
                  {d.status === "pending" ? (
                    <View style={styles.rowActions}>
                      <Button
                        label="Pay"
                        size="small"
                        accessibilityLabel={`Pay the ${fullDate(d.dueDate)} payment to ${item.name}`}
                        onPress={() => router.push(duePaySheet("borrowing", "pay", id, { due: d.id }))}
                      />
                      <Button
                        label="Will pay later"
                        variant="secondary"
                        size="small"
                        accessibilityLabel={`Will pay the ${fullDate(d.dueDate)} payment later`}
                        onPress={() => router.push(duePaySheet("borrowing", "later", id, { due: d.id }))}
                      />
                    </View>
                  ) : (
                    <View style={styles.start}>
                      <Tag label={d.status === "paid" ? "Paid" : "Before tracking"} tone="positive" />
                    </View>
                  )}
                </View>
              ))}
            </List>
          ) : null}
          <View style={styles.rowActions}>
            <Button
              label={b.returnOn ? "Edit return plan" : "Add return date"}
              variant="secondary"
              size="small"
              accessibilityLabel={`Change the return plan of ${item.name}`}
              onPress={() => router.push(borrowingSheet("returnPlan", id))}
            />
            <Button
              label={b.relationship ? "Edit details" : "Add details"}
              variant="secondary"
              size="small"
              accessibilityLabel={`Edit the details of ${item.name}`}
              onPress={() => router.push(borrowingSheet("details", id))}
            />
            {item.owedMinor === 0 ? (
              <Button label="Archive" variant="secondary" size="small" accessibilityLabel={`Archive ${item.name}`} onPress={() => router.push(borrowingSheet("archive", id))} />
            ) : null}
            {!item.hasRepayments ? (
              <Button label="Delete" variant="secondary" size="small" accessibilityLabel={`Delete ${item.name}`} onPress={() => router.push(borrowingSheet("delete", id))} />
            ) : null}
          </View>
          {item.owedMinor === 0 ? null : <Text style={dsText.caption}>Archive once repaid.</Text>}
          {item.payments.length > 0 ? (
            <List title="Payments">
              {item.payments.map((p, i) => (
                <Line key={p.id} first={i === 0}>
                  <Text style={[dsText.body, styles.flex, styles.num]}>{paymentLine(p, c)}</Text>
                  <PaymentActions date={p.paidOn} onEdit={() => router.push(duePaySheet("borrowing", "edit", id, { payment: p.id }))} onVoid={() => router.push(duePaySheet("borrowing", "void", id, { payment: p.id }))} />
                </Line>
              ))}
            </List>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Tax and other statutory dues
// ---------------------------------------------------------------------------

export function StatutorySection({ view, refresh }: { view: LoansView; refresh: () => Promise<void> }) {
  const router = useRouter();
  const s = view.statutory;
  if (!s) return null;
  return (
    <View testID="statutory-dues" style={styles.section}>
      <SectionHeader title="Statutory & legal liabilities" />
      <Card>
        <Text style={dsText.caption}>Still due</Text>
        <Text style={styles.total}>{money(s.totalDueMinor, view.currency)}</Text>
        <Text style={dsText.caption}>Nothing is posted until you pay</Text>
        <View style={styles.start}>
          <Button label="Add due" variant="secondary" icon={Plus} onPress={() => router.push(statutorySheet("add"))} />
        </View>
      </Card>
      {s.dues.length === 0 ? (
        <Card>
          <Text style={dsText.bodyStrong}>No dues yet</Text>
          <Text style={dsText.caption}>Add income tax payable, a traffic e-challan or other fine, or another statutory due such as property tax. We remind you when it is due.</Text>
        </Card>
      ) : (
        s.dues.map((d) => <StatutoryDue key={d.due.id} item={d} />)
      )}
      <Archived
        label="dues"
        items={s.archived.map((d) => ({ id: d.due.id, name: d.name, detail: `${money(d.due.amountMinor, d.due.currency)} paid` }))}
        onRestore={(id) => setStatutoryDueArchived(getSupabase(), { statutoryDueId: id, archived: false })}
        refresh={refresh}
      />
    </View>
  );
}

function StatutoryDue({ item }: { item: StatutoryItem }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const { due } = item;
  const c = due.currency;
  const id = due.id;
  const pending = item.item.status === "pending";
  return (
    <Card>
      <Head title={item.name} subtitle={statutorySubtitle(item)} tag={statutoryTag(item)} expanded={expanded} onToggle={() => setExpanded((e) => !e)} hint="Shows payments, Edit and Archive" />
      <View style={styles.figures}>
        <Figure label="Amount" value={money(due.amountMinor, c)} sub={item.paidMinor > 0 && item.leftMinor > 0 ? `${money(item.leftMinor, c)} left` : undefined} strong />
        <Figure label="Due" value={fullDate(due.dueDate)} right />
      </View>
      {pending ? (
        <View style={styles.start}>
          <Button label={item.paidMinor > 0 ? "Pay the rest" : "Pay"} size="small" accessibilityLabel={`Pay ${item.name}`} onPress={() => router.push(duePaySheet("statutory", "pay", id))} />
        </View>
      ) : null}
      {expanded ? (
        <View style={styles.detail}>
          <View style={styles.facts}>
            <Fact label="Amount" value={money(due.amountMinor, c)} />
            <Fact label="Paid" value={money(item.paidMinor, c)} />
            <Fact label="Left" value={money(item.leftMinor, c)} />
            <Fact label="Pay from" value={item.item.payFromAccountName ?? "Not chosen"} />
            {due.dueType === "fine" ? (
              <>
                <Fact label="Vehicle" value={vehicleLabel(due.vehicleKind) ?? "Not given"} />
                <Fact label="Issued in" value={[due.issuedCity, due.issuedState].filter(Boolean).join(", ") || "Not given"} />
              </>
            ) : null}
          </View>
          {pending && item.item.plannedOn ? (
            <Text style={dsText.caption}>
              Planned for {fullDate(item.item.plannedOn)}
              {item.item.plannedAccountName ? ` from ${item.item.plannedAccountName}` : ""}.
            </Text>
          ) : null}
          <Text style={dsText.caption}>{NOTHING_DEDUCTED}</Text>
          <View style={styles.rowActions}>
            {pending ? (
              <Button label="Will pay later" variant="secondary" size="small" accessibilityLabel={`Will pay ${item.name} later`} onPress={() => router.push(duePaySheet("statutory", "later", id))} />
            ) : null}
            <Button label="Edit" variant="secondary" size="small" accessibilityLabel={`Edit ${item.name}`} onPress={() => router.push(statutorySheet("edit", id))} />
            {item.state === "paid" ? (
              <Button label="Archive" variant="secondary" size="small" accessibilityLabel={`Archive ${item.name}`} onPress={() => router.push(statutorySheet("archive", id))} />
            ) : null}
            {!item.hasHistory ? (
              <Button label="Delete" variant="secondary" size="small" accessibilityLabel={`Delete ${item.name}`} onPress={() => router.push(statutorySheet("delete", id))} />
            ) : null}
          </View>
          {item.state === "paid" ? null : <Text style={dsText.caption}>Archive once fully paid.</Text>}
          {item.payments.length > 0 ? (
            <List title="Payments">
              {item.payments.map((p, i) => (
                <Line key={p.id} first={i === 0}>
                  <Text style={[dsText.body, styles.flex, styles.num]}>{paymentLine(p, c, "interest or penalty")}</Text>
                  <PaymentActions date={p.paidOn} onEdit={() => router.push(duePaySheet("statutory", "edit", id, { payment: p.id }))} onVoid={() => router.push(duePaySheet("statutory", "void", id, { payment: p.id }))} />
                </Line>
              ))}
            </List>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Shared parts
// ---------------------------------------------------------------------------

function Head({ title, subtitle, tag, expanded, onToggle, hint }: { title: string; subtitle: string; tag: { label: string; tone: Parameters<typeof Tag>[0]["tone"] }; expanded: boolean; onToggle: () => void; hint: string }) {
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${title}, ${tag.label}`}
      accessibilityHint={expanded ? "Hides the details" : hint}
      onPress={onToggle}
      style={({ pressed }) => [styles.head, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <View style={styles.titleRow}>
          <Text style={[dsText.cardTitle, styles.shrink]} numberOfLines={2}>
            {title}
          </Text>
          <Tag label={tag.label} tone={tag.tone} />
        </View>
        <Text style={dsText.caption} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      <Chevron size={18} color={mobile.colors.mutedSubtle} />
    </Pressable>
  );
}

function Figure({ label, value, sub, strong, right, small }: { label: string; value: string; sub?: string; strong?: boolean; right?: boolean; small?: boolean }) {
  return (
    <View style={[styles.flex, right && styles.right]}>
      <Text style={dsText.caption}>{label}</Text>
      <Text style={[small ? dsText.body : strong ? styles.amount : dsText.bodyStrong, styles.num, right && styles.rightText]}>{value}</Text>
      {sub ? <Text style={[dsText.caption, styles.num, right && styles.rightText]}>{sub}</Text> : null}
    </View>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.fact}>
      <Text style={dsText.caption}>{label}</Text>
      <Text style={[dsText.bodyStrong, styles.num]}>{value}</Text>
      {sub ? <Text style={dsText.caption}>{sub}</Text> : null}
    </View>
  );
}

function List({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.listWrap}>
      <Text style={styles.listTitle}>{title}</Text>
      <View style={styles.list}>{children}</View>
    </View>
  );
}

function Line({ first, children }: { first: boolean; children: ReactNode }) {
  return <View style={[styles.line, !first && styles.divider]}>{children}</View>;
}

function PaymentActions({ date, onEdit, onVoid }: { date: string; onEdit: () => void; onVoid: () => void }) {
  return (
    <View style={styles.lineActions}>
      <Button label="Edit" variant="secondary" size="small" accessibilityLabel={`Edit the payment of ${fullDate(date)}`} onPress={onEdit} />
      <Button label="Void" variant="secondary" size="small" accessibilityLabel={`Void the payment of ${fullDate(date)}`} onPress={onVoid} />
    </View>
  );
}

function Archived({
  label,
  items,
  onRestore,
  refresh,
}: {
  label: string;
  items: { id: string; name: string; detail: string }[];
  onRestore: (id: string) => Promise<WriteResult>;
  refresh: () => Promise<void>;
}) {
  const [show, setShow] = useState(false);
  const { busy, restore } = useRestore(refresh);
  if (items.length === 0) return null;
  return (
    <>
      <View style={styles.start}>
        <Button label={`${show ? "Hide" : "Show"} archived ${label} (${items.length})`} variant="secondary" size="small" onPress={() => setShow((s) => !s)} />
      </View>
      {show ? (
        <Card style={styles.archivedList}>
          {items.map((it, i) => (
            <View key={it.id} style={[styles.archivedRow, i > 0 && styles.divider]}>
              <View style={styles.flex}>
                <Text style={dsText.bodyStrong}>{it.name}</Text>
                <Text style={[dsText.caption, styles.num]}>{it.detail}</Text>
              </View>
              <Button label="Restore" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Restore ${it.name}`} onPress={() => void restore(() => onRestore(it.id))} />
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing[3] },
  group: { gap: spacing[2] },
  groupTitle: { ...dsText.caption, fontFamily: fontFamily.bodySemibold },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  start: { alignSelf: "flex-start" },
  right: { alignItems: "flex-end" },
  rightText: { textAlign: "right" },
  num: { fontVariant: ["tabular-nums"] },
  pressed: { backgroundColor: mobile.colors.canvas },
  head: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: mobile.tapTarget },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: spacing[2], rowGap: 4 },
  figures: { flexDirection: "row", gap: spacing[3] },
  amount: { fontFamily: fontFamily.heading, fontSize: fontSize.lg, color: mobile.colors.ink },
  total: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: mobile.colors.ink, fontVariant: ["tabular-nums"] },
  bar: { gap: 4 },
  level: { ...dsText.caption, fontFamily: fontFamily.bodySemibold, color: mobile.colors.ink },
  danger: { color: mobile.colors.warning },
  note: { gap: spacing[2], padding: spacing[3], borderRadius: mobile.radius.tile, backgroundColor: mobile.categoryTints.blue },
  noteText: { ...dsText.caption, fontFamily: fontFamily.bodySemibold, color: mobile.colors.ink },
  rowActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  detail: { gap: spacing[3], padding: spacing[3], borderRadius: mobile.radius.tile, backgroundColor: mobile.colors.canvas },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing[3] },
  fact: { width: "50%", paddingRight: spacing[2], gap: 2 },
  listWrap: { gap: spacing[1] },
  listTitle: { ...dsText.caption, fontFamily: fontFamily.bodySemibold },
  list: { borderRadius: mobile.radius.tile, borderWidth: 1, borderColor: mobile.colors.line, backgroundColor: mobile.colors.surface, paddingHorizontal: spacing[3] },
  line: { gap: spacing[2], paddingVertical: spacing[2] },
  lineActions: { flexDirection: "row", gap: spacing[2] },
  dueLine: { gap: spacing[2], paddingVertical: spacing[2] },
  divider: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
  archivedList: { gap: 0, paddingVertical: spacing[2] },
  archivedRow: { flexDirection: "row", alignItems: "center", gap: spacing[2], paddingVertical: spacing[3] },
});
