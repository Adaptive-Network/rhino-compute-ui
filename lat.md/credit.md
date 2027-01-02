# Credit

Users pay for runs in advance: they top up at Stripe, and each run takes what it cost. Courses aren't sold, and nobody is paid out.

Prepaid, because one run costs a fraction of a cent, far less than the fee on a card payment. It also means that nobody can run up a bill.

## Switching it on

Without `STRIPE_SECRET_KEY`, runs are free and nothing is recorded as credit. With it, [[server/compute/credit.ts#creditSettings]] also reads `CREDIT_MARGIN_PERCENT`, what comes on top of the cost, which is 0 unless it is set.

The kind of key decides between Stripe's test mode and real money. Each has its own balance, so credit from test cards is worth nothing once the real key is there. A run that started before the key was set is never charged.

## Balance

The balance is the sum of `credit_entries`, which are only added or corrected by the server itself. It isn't stored anywhere else, so it can't disagree with its history.

Amounts are whole millionths of a dollar. Users can read their own entries, and `app_user` has no grant to write any, so a mistake in a query can't give someone credit.

## Top-ups

People pay on Stripe's own page, so no card number reaches this app. Three amounts are offered, [[shared/credit.ts#TOP_UPS]].

[[server/utils/stripe.ts#startTopUp]] notes the payment and sends the user there. Two things can say that it was paid: Stripe's webhook, and the page that the user comes back to. Both call [[server/utils/stripe.ts#finishTopUp]], which asks Stripe instead of believing the caller, and [[server/compute/credit.ts#addTopUp]] adds the credit once, however often it is called.

The webhook has no user, so it is public. [[server/utils/stripe.ts#handleStripeEvent]] checks Stripe's signature first, and ignores events of the other mode.

## What a run takes

What a run costs is only known afterwards. So [[server/compute/credit.ts#holdCredit]] sets [[shared/credit.ts#HOLD_MICROS]] aside before it starts, and refuses the run if there is less. Several at once wait for each other, so they can't spend the same credit.

[[server/compute/credit.ts#settleRuns]] then puts the cost in the place of the hold. It runs whenever Vercel's numbers about a sandbox are saved ([[workspaces#Workspaces#Spend]]), so a run whose workflow died is charged too. A run that never got a sandbox costs nothing. The margin is the one from when the run started.

A run can cost more than what was set aside, which can take the balance a little below zero. The next run then needs a top-up.

### Who it is taken from

The person whose spend the run is ([[workspaces#Workspaces#Who pays]]): who started it, or the instructor when it came with their course. If that instructor has no credit, the run is refused, and the student is told why.

Snapshots that a charged run had to build are taken from the workspace's owner, who can go below zero by that. The shared base is taken from nobody, and neither is storage. Admins need no credit, because they run on the account of whoever runs the app.

## Refunds and disputes

Refunds are made in Stripe's dashboard, and the credit follows. Stripe gives the total that was refunded so far, so news that arrives late or twice changes nothing.

A disputed payment is taken off when Stripe withdraws the money, and returned if the dispute is won. See [[server/compute/credit.ts#correctTopUp]]. Credit that was already used leaves the balance below zero.
