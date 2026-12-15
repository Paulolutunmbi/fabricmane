import { Fragment } from "react";
import { GIFT_LABEL_PRICES } from "@/lib/gift/label";

/**
 * "The ₦59K | ₦99K Gift" with the pipe drawn as a thin rule (aria-hidden) and " and " for screen readers only.
 * `shortOnPhones`: below 400px "The " is dropped so the menu stays on one line.
 */
export function GiftLabel({ shortOnPhones = false }: { shortOnPhones?: boolean }) {
  return (
    <>
      <span className={shortOnPhones ? "hidden min-[400px]:inline" : undefined}>The </span>
      {GIFT_LABEL_PRICES.map((p, i) => (
        <Fragment key={p}>
          {i > 0 && (
            <>
              <span aria-hidden data-gift-pipe className="mx-[0.35em] inline-block h-[0.85em] w-px bg-current align-[-0.08em] opacity-60" />
              <span className="sr-only"> and </span>
            </>
          )}
          {p}
        </Fragment>
      ))}{" "}
      Gift
    </>
  );
}
