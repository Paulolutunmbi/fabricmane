"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { customerGiftText, giftOptionText } from "@/lib/gift/gift-text";
import { ABROAD_DELIVERY_NOTE, calculateOrder, naira } from "@/lib/gift/pricing";
import { GIFT, OUTSIDE_LAGOS_STATES, tierHasOption, TIER_LIST, type DeliveryArea, type GiftPrices, type GiftTierId } from "@/lib/gift/settings";
import { signatureChoice, SIGNATURES } from "@/lib/gift/signature-options";
import type { Stock } from "@/lib/gift/stock-rules";
import { CARD_MESSAGE_MAX, charCount, cleanCardMessage, fieldErrors, orderSchema, type OrderField } from "@/lib/gift/validation";
import { CHOOSE_GIFT_EVENT } from "./ChooseGiftButton";
import { clearDraft, updateDraft, useDraft, type Other, type Values } from "./draft";
import { OrderSummary } from "./OrderSummary";
import { StockNote } from "./StockNote";

/** Errors by field name; other addresses use "otherAddresses.<n>.<field>" and the box grouping uses "boxAddress". */
type Errors = Partial<Record<OrderField | "form" | string, string>>;

const EMPTY_OTHER: Other = { recipientName: "", recipientPhone: "", deliveryAddress: "", deliveryArea: "", state: "", country: "", preferredDeliveryDate: "" };

/** Renumbers addresses 1, 2, 3 in the order the boxes first use them (so the server's rule always holds). */
function renumber(boxes: number[]): number[] {
  const map = new Map<number, number>();
  return boxes.map((b) => {
    if (!map.has(b)) map.set(b, map.size + 1);
    return map.get(b) as number;
  });
}

/** DOM order of the fields: the first one with an error gets the focus. */
const FIELD_ORDER: OrderField[] = [
  "buyerName", "buyerPhone", "buyerEmail", "giftTier", "giftOption", "gifts", "quantity", "recipientName", "recipientPhone", "deliveryAddress",
  "deliveryArea", "state", "country", "preferredDeliveryDate", "cardMessage", "ambassadorCode",
];

const AREAS: { value: DeliveryArea; label: string }[] = [
  { value: "lagos", label: "Lagos" },
  { value: "outside-lagos", label: "Outside Lagos" },
  { value: "abroad", label: "Abroad" },
];

/** A UUID made in the browser once per page load; sent again on a retry so the server never saves two orders. */
function newSubmissionId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const INPUT =
  "mt-1.5 block w-full rounded-xl border-[1.5px] border-line bg-white px-3.5 py-3 text-base text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none aria-[invalid=true]:border-brand-dark disabled:bg-tile";
const LABEL = "block font-bold";

/** The error line under a field. Always in the page (empty when fine) so screen readers announce new errors. */
function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} className="mt-1.5 text-sm font-medium text-brand-dark empty:mt-0" aria-live="polite">
      {message ?? ""}
    </p>
  );
}

export function GiftOrderForm({ formStartedAt, today, stock, prices, photos }: { formStartedAt: string; today: string; stock: Stock | null; prices: GiftPrices; photos: Record<string, string> }) {
  const router = useRouter();
  const uid = useId();
  // Everything typed lives in the draft, so the selection pages (and a reload) never lose it.
  const { values, gifts, sameAddress, boxAddr, others } = useDraft();
  const setValues = (change: (v: Values) => Values) => updateDraft((d) => ({ ...d, values: change(d.values) }));
  const setSameAddress = (yes: boolean) => updateDraft((d) => ({ ...d, sameAddress: yes }));
  const setBoxAddr = (list: number[]) => updateDraft((d) => ({ ...d, boxAddr: list }));
  const setOthers = (list: Other[]) => updateDraft((d) => ({ ...d, others: list }));
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const submissionId = useRef<string>("");
  const formRef = useRef<HTMLFormElement>(null);
  const focusFirstError = useRef(false);

  const placed = useRef(false);
  const soldOut = stock !== null && Object.values(stock.tiers).every((n) => n === 0);

  // Next.js keeps this form alive behind the confirmation page: once an order is placed, the next one starts empty.
  useEffect(() => {
    submissionId.current ||= newSubmissionId();
    return () => {
      if (!placed.current) return;
      placed.current = false;
      submissionId.current = "";
      setSending(false);
      clearDraft();
    };
  }, []);

  // "Choose this gift" on a card has put its tier and option in the draft: bring the form into view.
  useEffect(() => {
    function onChoose() {
      setErrors((er) => ({ ...er, giftTier: undefined, giftOption: undefined }));
      const select = document.getElementById(`${uid}-giftOption`);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("order")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      select?.focus({ preventScroll: true });
    }
    window.addEventListener(CHOOSE_GIFT_EVENT, onChoose);
    return () => window.removeEventListener(CHOOSE_GIFT_EVENT, onChoose);
  }, [uid]);

  // After a failed submit, move the focus to the first field with an error.
  useEffect(() => {
    if (!focusFirstError.current) return;
    focusFirstError.current = false;
    const first = FIELD_ORDER.find((f) => errors[f]) ?? Object.keys(errors).find((k) => k.startsWith("otherAddresses.") || k === "boxAddress");
    const el = first
      ? (formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`) ?? null)
      : errors.form
        ? document.getElementById(`${uid}-form-error`)
        : null;
    el?.focus();
  }, [errors, uid]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key as OrderField]) setErrors((er) => ({ ...er, [key]: undefined }));
  };

  /** A new tier keeps the chosen option only if that tier has it (it never does: the names differ). */
  const chooseTier = (tier: GiftTierId) => {
    setValues((v) => ({ ...v, giftTier: tier, giftOption: v.giftOption && tierHasOption(tier, v.giftOption) ? v.giftOption : "" }));
    if (errors.giftTier) setErrors((er) => ({ ...er, giftTier: undefined }));
  };
  const tier = values.giftTier ? GIFT.tiers[values.giftTier] : null;

  // Deliveries start on firstDeliveryDate; after that, from today.
  const firstDay = today > GIFT.firstDeliveryDate ? today : GIFT.firstDeliveryDate;

  const qty = Number(values.quantity);
  const qtyValid = Number.isInteger(qty) && qty >= 1 && qty <= GIFT.maxBoxes;
  const canSplit = qtyValid && qty >= 2 && qty < prices.bulkMinBoxes;
  const split = canSplit && !sameAddress;
  // The box-to-address list for the current quantity (box 1 always goes to address 1).
  const boxes = split ? Array.from({ length: qty }, (_, i) => (i === 0 ? 1 : (boxAddr[i] ?? 1))) : [];
  const addressCount = split ? Math.max(...boxes) : 1;
  const otherList = split ? Array.from({ length: addressCount - 1 }, (_, i) => others[i] ?? EMPTY_OTHER) : [];
  const setBox = (i: number, value: number) => setBoxAddr(renumber(boxes.map((b, k) => (k === i ? value : b))));
  const setOther = (i: number, patch: Partial<Other>) => {
    setOthers(otherList.map((o, k) => (k === i ? { ...o, ...patch } : o)));
    setErrors((er) => {
      const next = { ...er };
      for (const k of Object.keys(patch)) delete next[`otherAddresses.${i}.${k}`];
      return next;
    });
  };
  // The Signature Gift: the chosen type of each box ("" while not chosen).
  const isSignature = values.giftTier === "signature";
  const chosen = isSignature && qtyValid ? Array.from({ length: qty }, (_, i) => gifts[i] ?? "") : [];
  const giftText = isSignature ? customerGiftText(giftOptionText(chosen.filter(Boolean))) : values.giftOption;
  const boxesAt = (n: number) => boxes.filter((b) => b === n).length;
  // Shown only: the server prices the order again from the tier.
  const pricing = qtyValid && tier ? calculateOrder({ quantity: qty, deliveryArea: values.deliveryArea || "lagos", tier: tier.id, deliveries: [{ area: values.deliveryArea || "lagos" }, ...otherList.map((o) => ({ area: (o.deliveryArea || "lagos") as DeliveryArea }))] }, prices) : null;
  const cardCount = charCount(cleanCardMessage(values.cardMessage));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending || soldOut) return;
    const honeypot = (formRef.current?.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    const payload = { ...values, gifts: chosen, boxAddress: split ? boxes : undefined, otherAddresses: otherList };
    const check = orderSchema().safeParse(payload);
    if (!check.success && !honeypot) {
      focusFirstError.current = true;
      setErrors(fieldErrors(check.error));
      return;
    }
    setSending(true);
    setErrors({});
    submissionId.current ||= newSubmissionId();
    try {
      const res = await fetch("/api/gift/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, submissionId: submissionId.current, formStartedAt, website: honeypot }),
      });
      const data = (await res.json().catch(() => null)) as { ok: boolean; token?: string; errors?: Errors } | null;
      if (data?.ok && data.token) {
        placed.current = true;
        router.push(`/gift/thanks/${data.token}`);
        return; // keep the button disabled while the confirmation opens
      }
      focusFirstError.current = true;
      setErrors(data?.errors ?? { form: "Something went wrong. Please try again." });
    } catch {
      focusFirstError.current = true;
      setErrors({ form: "We could not reach the server. Check your connection and try again." });
    }
    setSending(false);
  }

  /** Props shared by every input: id, error wiring and the data-field marker used to focus the first error. */
  const field = (name: OrderField, describedBy?: string) => ({
    id: `${uid}-${name}`,
    name,
    "data-field": name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": [errors[name] ? `${uid}-${name}-error` : "", describedBy ?? ""].filter(Boolean).join(" ") || undefined,
  });
  const err = (name: OrderField) => <FieldError id={`${uid}-${name}-error`} message={errors[name]} />;

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="mt-6" aria-describedby={soldOut ? `${uid}-soldout` : undefined}>
      {soldOut && (
        <p id={`${uid}-soldout`} role="status" className="mb-6 rounded-xl bg-ink px-4 py-3 text-center text-lg font-extrabold text-white">
          Sold out
        </p>
      )}
      <fieldset disabled={soldOut} className="space-y-10">
        {/* Buyer */}
        <fieldset className="space-y-5">
          <legend className="mb-4 text-xl font-extrabold tracking-tight">Your details</legend>
          <div>
            <label htmlFor={`${uid}-buyerName`} className={LABEL}>Full name</label>
            <input {...field("buyerName")} type="text" autoComplete="name" className={INPUT} value={values.buyerName} onChange={(e) => set("buyerName", e.target.value)} />
            {err("buyerName")}
          </div>
          <div>
            <label htmlFor={`${uid}-buyerPhone`} className={LABEL}>WhatsApp number</label>
            <input
              {...field("buyerPhone", `${uid}-buyerPhone-hint`)}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0801 234 5678"
              className={INPUT}
              value={values.buyerPhone}
              onChange={(e) => set("buyerPhone", e.target.value)}
            />
            <p id={`${uid}-buyerPhone-hint`} className="mt-1 text-sm text-muted">Outside Nigeria? Start with + and your country code.</p>
            {err("buyerPhone")}
          </div>
          <div>
            <label htmlFor={`${uid}-buyerEmail`} className={LABEL}>Email</label>
            <input {...field("buyerEmail")} type="email" inputMode="email" autoComplete="email" className={INPUT} value={values.buyerEmail} onChange={(e) => set("buyerEmail", e.target.value)} />
            {err("buyerEmail")}
          </div>
        </fieldset>

        {/* Gift */}
        <fieldset className="space-y-5">
          <legend className="mb-4 text-xl font-extrabold tracking-tight">Your gift</legend>
          <fieldset
            data-field="giftTier"
            tabIndex={-1}
            aria-invalid={errors.giftTier ? true : undefined}
            aria-describedby={errors.giftTier ? `${uid}-giftTier-error` : undefined}
            className="focus:outline-none"
          >
            <legend className={LABEL}>Gift tier</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {TIER_LIST.map((t) => (
                <label
                  key={t.id}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-[1.5px] border-line px-2 py-3 text-center text-sm font-bold transition-colors has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-dark sm:text-base"
                >
                  <input
                    type="radio"
                    name="giftTier"
                    value={t.id}
                    checked={values.giftTier === t.id}
                    onChange={() => chooseTier(t.id)}
                    className="sr-only"
                  />
                  {t.name}
                  <span className="font-medium">{naira(t.boxPrice)}</span>
                  {stock && <StockNote left={stock.tiers[t.id]} className="text-xs text-inherit!" />}
                </label>
              ))}
            </div>
            {err("giftTier")}
          </fieldset>
          {!isSignature && <div>
            <label htmlFor={`${uid}-giftOption`} className={LABEL}>Gift option</label>
            <select {...field("giftOption")} className={INPUT} value={values.giftOption} onChange={(e) => set("giftOption", e.target.value)}>
              <option value="">{tier ? "Choose a gift" : "Choose a gift tier first"}</option>
              {tier?.options.map((o) => (
                <option key={o.slug} value={o.name}>{o.name}</option>
              ))}
            </select>
            {err("giftOption")}
          </div>}
          <div>
            <label htmlFor={`${uid}-quantity`} className={LABEL}>Number of boxes</label>
            <div className="mt-1.5 flex items-stretch gap-2">
              <button
                type="button"
                aria-label="One box fewer"
                onClick={() => set("quantity", String(Math.max(1, (qtyValid ? qty : 1) - 1)))}
                className="w-12 shrink-0 rounded-xl border-[1.5px] border-line text-xl font-bold transition-colors hover:border-ink"
              >
                −
              </button>
              <input
                {...field("quantity")}
                type="number"
                inputMode="numeric"
                min={1}
                max={GIFT.maxBoxes}
                step={1}
                className={`${INPUT} mt-0 w-24 text-center`}
                value={values.quantity}
                onChange={(e) => set("quantity", e.target.value)}
              />
              <button
                type="button"
                aria-label="One box more"
                onClick={() => set("quantity", String(Math.min(GIFT.maxBoxes, (qtyValid ? qty : 0) + 1)))}
                className="w-12 shrink-0 rounded-xl border-[1.5px] border-line text-xl font-bold transition-colors hover:border-ink"
              >
                +
              </button>
            </div>
            {err("quantity")}
          </div>
          {isSignature && qtyValid && (
            <div data-field="gifts" tabIndex={-1} className="focus:outline-none">
              <p className={LABEL}>{qty === 1 ? "Your fabric" : "Fabric for each box"}</p>
              <ul className="mt-2 space-y-2">
                {chosen.map((id, i) => {
                  const choice = signatureChoice(id);
                  const photo = photos[id];
                  return (
                    <li key={i} className="flex items-center gap-3 rounded-xl border-[1.5px] border-line p-2.5">
                      <span className="relative h-16 w-13 shrink-0 overflow-hidden rounded-lg bg-tile">
                        {photo && <Image src={photo} alt="" fill sizes="64px" className="object-cover" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        {qty > 1 && <span className="block text-sm text-muted">Box {i + 1}</span>}
                        <span className={`block leading-snug ${choice ? "font-bold" : "text-muted"}`}>{choice?.name ?? "Not chosen yet"}</span>
                      </span>
                      <Link
                        href={`/gift/signature/${choice?.slug ?? SIGNATURES[0].slug}`}
                        onClick={() => {
                          updateDraft((d) => ({ ...d, target: i }));
                          setErrors((er) => ({ ...er, gifts: undefined }));
                        }}
                        className="shrink-0 rounded-full border-[1.5px] border-brand px-4 py-2 text-sm font-bold text-brand transition-colors hover:bg-brand hover:text-white"
                      >
                        {choice ? "Change" : "Choose"}<span className="sr-only">{qty > 1 ? ` the fabric for box ${i + 1}` : " your fabric"}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {err("gifts")}
            </div>
          )}
        </fieldset>

        {/* Recipient */}
        <fieldset className="space-y-5">
          <legend className="mb-4 text-xl font-extrabold tracking-tight">Who is it for?</legend>
          <div>
            <label htmlFor={`${uid}-recipientName`} className={LABEL}>Recipient&apos;s full name</label>
            <input {...field("recipientName")} type="text" autoComplete="off" className={INPUT} value={values.recipientName} onChange={(e) => set("recipientName", e.target.value)} />
            {err("recipientName")}
          </div>
          <div>
            <label htmlFor={`${uid}-recipientPhone`} className={LABEL}>Recipient&apos;s phone</label>
            <input
              {...field("recipientPhone")}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="0801 234 5678"
              className={INPUT}
              value={values.recipientPhone}
              onChange={(e) => set("recipientPhone", e.target.value)}
            />
            {err("recipientPhone")}
          </div>
          <div>
            <label htmlFor={`${uid}-deliveryAddress`} className={LABEL}>Full delivery address</label>
            <textarea
              {...field("deliveryAddress")}
              rows={3}
              autoComplete="off"
              maxLength={300}
              className={INPUT}
              value={values.deliveryAddress}
              onChange={(e) => set("deliveryAddress", e.target.value)}
            />
            {err("deliveryAddress")}
          </div>
        </fieldset>

        {/* Delivery */}
        <fieldset className="space-y-5">
          <legend className="mb-4 text-xl font-extrabold tracking-tight">Delivery</legend>
          <fieldset
            data-field="deliveryArea"
            tabIndex={-1}
            aria-invalid={errors.deliveryArea ? true : undefined}
            aria-describedby={errors.deliveryArea ? `${uid}-deliveryArea-error` : undefined}
            className="focus:outline-none"
          >
            <legend className={LABEL}>Delivery area</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {AREAS.map((a) => (
                <label
                  key={a.value}
                  className="flex cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-line px-2 py-3 text-center text-sm font-bold transition-colors has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-dark sm:text-base"
                >
                  <input
                    type="radio"
                    name="deliveryArea"
                    value={a.value}
                    checked={values.deliveryArea === a.value}
                    onChange={() => set("deliveryArea", a.value)}
                    className="sr-only"
                  />
                  {a.label}
                </label>
              ))}
            </div>
            {err("deliveryArea")}
          </fieldset>

          {values.deliveryArea === "outside-lagos" && (
            <div>
              <label htmlFor={`${uid}-state`} className={LABEL}>State</label>
              <select {...field("state")} autoComplete="address-level1" className={INPUT} value={values.state} onChange={(e) => set("state", e.target.value)}>
                <option value="">Choose a state</option>
                {OUTSIDE_LAGOS_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              {err("state")}
            </div>
          )}
          {values.deliveryArea === "abroad" && (
            <div>
              <label htmlFor={`${uid}-country`} className={LABEL}>Country</label>
              <input {...field("country")} type="text" autoComplete="country-name" maxLength={60} className={INPUT} value={values.country} onChange={(e) => set("country", e.target.value)} />
              {err("country")}
            </div>
          )}

          <div>
            <label htmlFor={`${uid}-preferredDeliveryDate`} className={LABEL}>Preferred delivery date</label>
            <input
              {...field("preferredDeliveryDate")}
              type="date"
              min={firstDay}
              max={GIFT.latestDeliveryDate}
              className={INPUT}
              value={values.preferredDeliveryDate}
              onChange={(e) => set("preferredDeliveryDate", e.target.value)}
            />
            <p className="mt-1 text-sm text-muted">{GIFT.promo.delivery}</p>
            {err("preferredDeliveryDate")}
          </div>

          {values.deliveryArea === "abroad" && <p role="status" className="rounded-xl bg-tile px-4 py-3 text-ink">{ABROAD_DELIVERY_NOTE}</p>}
        </fieldset>

        {/* Several boxes, several addresses */}
        {canSplit && (
          <fieldset className="space-y-5">
            <legend className="mb-4 text-xl font-extrabold tracking-tight">Where do the boxes go?</legend>
            <fieldset data-field="boxAddress" tabIndex={-1} className="focus:outline-none">
              <legend className={LABEL}>Deliver all boxes to the same address?</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[true, false].map((yes) => (
                  <label key={String(yes)} className="flex cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-line px-2 py-3 text-center font-bold has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white">
                    <input type="radio" name="sameAddress" checked={sameAddress === yes} onChange={() => setSameAddress(yes)} className="sr-only" />
                    {yes ? "Yes" : "No"}
                  </label>
                ))}
              </div>
              <FieldError id={`${uid}-boxAddress-error`} message={errors.boxAddress} />
            </fieldset>
            {split && (
              <div className="space-y-3">
                <p className="text-sm text-muted">Box 1 goes to the address above. Choose where each other box goes.</p>
                {boxes.map((b, i) =>
                  i === 0 ? null : (
                    <div key={i} className="flex items-center gap-3">
                      <label htmlFor={`${uid}-box-${i}`} className="w-16 shrink-0 font-bold">Box {i + 1}</label>
                      <select id={`${uid}-box-${i}`} className={INPUT.replace("mt-1.5 ", "")} value={b} onChange={(e) => setBox(i, Number(e.target.value))}>
                        {Array.from({ length: Math.max(...boxes.slice(0, i)) }, (_, j) => j + 1).map((n) => (
                          <option key={n} value={n}>Same as box {boxes.indexOf(n) + 1}</option>
                        ))}
                        <option value={Math.max(...boxes.slice(0, i)) + 1}>A different address</option>
                      </select>
                    </div>
                  ),
                )}
              </div>
            )}
            {split &&
              otherList.map((o, i) => {
                const n = i + 2;
                const k = (name: string) => `otherAddresses.${i}.${name}`;
                const e = (name: string) => errors[k(name)];
                const fld = (name: keyof Other) => ({ id: `${uid}-${k(name)}`, "data-field": k(name), "aria-invalid": e(name) ? true : undefined });
                const ErrLine = ({ name }: { name: string }) => <FieldError id={`${uid}-${k(name)}-error`} message={e(name)} />;
                return (
                  <fieldset key={n} className="space-y-4 rounded-[14px] border-[1.5px] border-line p-4">
                    <legend className="px-1 text-lg font-extrabold">Address {n} ({boxesAt(n)} {boxesAt(n) === 1 ? "box" : "boxes"})</legend>
                    <div>
                      <label htmlFor={`${uid}-${k("recipientName")}`} className={LABEL}>Recipient&apos;s full name</label>
                      <input {...fld("recipientName")} type="text" autoComplete="off" className={INPUT} value={o.recipientName} onChange={(ev) => setOther(i, { recipientName: ev.target.value })} />
                      <ErrLine name="recipientName" />
                    </div>
                    <div>
                      <label htmlFor={`${uid}-${k("recipientPhone")}`} className={LABEL}>Recipient&apos;s phone</label>
                      <input {...fld("recipientPhone")} type="tel" inputMode="tel" autoComplete="off" placeholder="0801 234 5678" className={INPUT} value={o.recipientPhone} onChange={(ev) => setOther(i, { recipientPhone: ev.target.value })} />
                      <ErrLine name="recipientPhone" />
                    </div>
                    <div>
                      <label htmlFor={`${uid}-${k("deliveryAddress")}`} className={LABEL}>Full delivery address</label>
                      <textarea {...fld("deliveryAddress")} rows={3} maxLength={300} autoComplete="off" className={INPUT} value={o.deliveryAddress} onChange={(ev) => setOther(i, { deliveryAddress: ev.target.value })} />
                      <ErrLine name="deliveryAddress" />
                    </div>
                    <div>
                      <label htmlFor={`${uid}-${k("deliveryArea")}`} className={LABEL}>Delivery area</label>
                      <select {...fld("deliveryArea")} className={INPUT} value={o.deliveryArea} onChange={(ev) => setOther(i, { deliveryArea: ev.target.value as DeliveryArea | "" })}>
                        <option value="">Choose an area</option>
                        {AREAS.map((a) => (
                          <option key={a.value} value={a.value}>{a.label}</option>
                        ))}
                      </select>
                      <ErrLine name="deliveryArea" />
                    </div>
                    {o.deliveryArea === "outside-lagos" && (
                      <div>
                        <label htmlFor={`${uid}-${k("state")}`} className={LABEL}>State</label>
                        <select {...fld("state")} className={INPUT} value={o.state} onChange={(ev) => setOther(i, { state: ev.target.value })}>
                          <option value="">Choose a state</option>
                          {OUTSIDE_LAGOS_STATES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                        <ErrLine name="state" />
                      </div>
                    )}
                    {o.deliveryArea === "abroad" && (
                      <div>
                        <label htmlFor={`${uid}-${k("country")}`} className={LABEL}>Country</label>
                        <input {...fld("country")} type="text" maxLength={60} className={INPUT} value={o.country} onChange={(ev) => setOther(i, { country: ev.target.value })} />
                        <ErrLine name="country" />
                      </div>
                    )}
                    <div>
                      <label htmlFor={`${uid}-${k("preferredDeliveryDate")}`} className={LABEL}>Preferred delivery date</label>
                      <input {...fld("preferredDeliveryDate")} type="date" min={firstDay} max={GIFT.latestDeliveryDate} className={INPUT} value={o.preferredDeliveryDate} onChange={(ev) => setOther(i, { preferredDeliveryDate: ev.target.value })} />
                      <ErrLine name="preferredDeliveryDate" />
                    </div>
                    {o.deliveryArea === "abroad" && <p role="status" className="rounded-xl bg-tile px-4 py-3 text-ink">{ABROAD_DELIVERY_NOTE}</p>}
                  </fieldset>
                );
              })}
          </fieldset>
        )}

        {/* Card */}
        <fieldset className="space-y-5">
          <legend className="mb-4 text-xl font-extrabold tracking-tight">The card</legend>
          <div>
            <label htmlFor={`${uid}-cardMessage`} className={LABEL}>Your message for the handwritten card</label>
            <textarea
              {...field("cardMessage", `${uid}-cardMessage-count`)}
              rows={4}
              className={INPUT}
              value={values.cardMessage}
              onChange={(e) => set("cardMessage", e.target.value)}
            />
            <p id={`${uid}-cardMessage-count`} className={`mt-1 text-right text-sm ${cardCount > CARD_MESSAGE_MAX ? "font-bold text-brand-dark" : "text-muted"}`}>
              {cardCount} / {CARD_MESSAGE_MAX}
            </p>
            {err("cardMessage")}
          </div>
          <div>
            <label htmlFor={`${uid}-ambassadorCode`} className={LABEL}>
              Ambassador code <span className="font-medium text-muted">(optional)</span>
            </label>
            <input
              {...field("ambassadorCode")}
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={20}
              placeholder="TOLU59"
              className={`${INPUT} uppercase`}
              value={values.ambassadorCode}
              onChange={(e) => set("ambassadorCode", e.target.value)}
            />
            {err("ambassadorCode")}
          </div>
        </fieldset>

        {/* Honeypot: hidden from people and screen readers; bots that fill it are ignored. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>

        {/* Summary and submit */}
        <section aria-labelledby={`${uid}-summary`} className="rounded-[14px] bg-tile p-4 sm:p-6">
          <h3 id={`${uid}-summary`} className="mb-3 text-xl">Your order</h3>
          {tier && (
            <p className="mb-3 font-bold">
              {tier.name}
              {giftText && `: ${giftText}`}
            </p>
          )}
          <div aria-live="polite">
            {pricing && tier ? (
              <>
                <OrderSummary quantity={qty} pricing={pricing} variant="form" areaPending={!values.deliveryArea} bulkMinBoxes={prices.bulkMinBoxes} boxPrice={tier.boxPrice} />
                {split && !pricing.corporate && (
                  <ul className="mt-3 space-y-1 text-sm">
                    {pricing.deliveryFees.map((fee, i) => {
                      const area = i === 0 ? values.deliveryArea : otherList[i - 1]?.deliveryArea;
                      return (
                        <li key={i} className="flex justify-between gap-3">
                          <span>Address {i + 1}: {boxesAt(i + 1)} {boxesAt(i + 1) === 1 ? "box" : "boxes"}, {area ? AREAS.find((a) => a.value === area)?.label : "area not chosen"}</span>
                          <span className="font-bold">{!area ? "" : fee === null ? "To be confirmed" : fee === 0 ? "Free" : naira(fee)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            ) : !tier ? (
              <p className="text-muted">Choose a gift tier to see the price.</p>
            ) : (
              <p className="text-muted">Enter a number of boxes from 1 to {GIFT.maxBoxes}.</p>
            )}
          </div>

          <p id={`${uid}-form-error`} tabIndex={-1} role="alert" className="mt-4 font-bold text-brand-dark empty:hidden focus:outline-none">
            {errors.form ?? ""}
          </p>

          <button
            type="submit"
            disabled={sending || soldOut}
            className="mt-5 w-full rounded-full bg-brand px-7 py-3.5 text-lg font-bold text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {/* WORDING: owner to confirm (button label) */}
            {soldOut ? "Sold out" : sending ? "Sending your order…" : "Place my pre-order"}
          </button>
          <p className="mt-3 text-center text-sm font-bold">{GIFT.promo.closes}</p>
          <p className="mt-1 text-center text-sm text-muted">We use these details only to process your order.</p>
        </section>
      </fieldset>
    </form>
  );
}
