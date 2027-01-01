/** Amounts of credit are whole millionths of a dollar, because a run costs a fraction of a cent and sums must be exact. */
export const MICROS = 1_000_000;
/** In dollars. Small ones would mostly pay for the card fee. */
export const TOP_UPS = [10, 25, 50] as const;
/** Held back while a run is going, because its cost is only known afterwards. Most runs cost far less. */
export const HOLD_MICROS = 50_000;

/** A `run` starts as a hold, and its cost takes the place of that. `snapshot` is for building the user's workspace. */
export type CreditKind = "top_up" | "run" | "snapshot" | "refund" | "dispute" | "dispute_won";
export type PaymentStatus = "open" | "paid" | "expired";

/** What a cost takes from someone's credit, rounded up to the next millionth. */
// The sum of two fractions can end in ...0000001, which isn't a reason to round up.
export const chargeMicros = (usd: number, marginPercent: number) => Math.ceil(Number((usd * (1 + marginPercent / 100) * MICROS).toFixed(3)));
