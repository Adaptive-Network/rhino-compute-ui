<script setup lang="ts">
import { type CreditKind, TOP_UPS } from "#shared/credit";

usePage("Credit");
const { credit, refresh, error } = useCredit();
const route = useRoute();
const toast = useToast();

const KINDS: Record<CreditKind, string> = { top_up: "Top-up", run: "Run", snapshot: "Building your workspace", refund: "Refund", dispute: "Disputed payment", dispute_won: "Dispute settled" };

const starting = ref<number | null>(null);
async function topUp(dollars: number) {
  starting.value = dollars;
  try {
    const { url } = await $fetch("/api/credit/top-up", { method: "POST", body: { dollars } });
    window.location.assign(url);
  } catch (e) {
    toast.add({ title: "Couldn't start the top-up", description: errorText(e), color: "error" });
    starting.value = null;
  }
}

/** Stripe sends people back here with the id of what they paid. */
onMounted(async () => {
  const sessionId = route.query.session;
  if (typeof sessionId !== "string") return;
  try {
    const { status } = await $fetch("/api/credit/confirm", { method: "POST", body: { sessionId } });
    if (status === "paid") toast.add({ title: "Your credit is topped up", color: "success" });
    else toast.add({ title: "Your payment isn't through yet", description: "The credit is added as soon as it is.", color: "info" });
    await refresh();
  } catch (e) {
    toast.add({ title: "Couldn't check your payment", description: `${errorText(e)}. If you paid, the credit still arrives by itself.`, color: "warning" });
  }
  await navigateTo("/credit", { replace: true });
});
</script>

<template>
  <div class="space-y-10">
    <UAlert v-if="error" color="error" variant="subtle" title="Couldn't load your credit" :description="errorText(error)" />
    <template v-else-if="credit?.isOn">
      <section class="space-y-4">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-2xl font-semibold text-highlighted">Credit</h1>
          <UBadge v-if="credit.isTest" label="Test mode, no real money" color="warning" variant="subtle" />
        </div>
        <p v-if="!credit.needsCredit" class="text-muted">You're an admin, so your runs don't need credit.</p>
        <template v-else>
          <div class="node-card flex flex-wrap items-center justify-between gap-6 p-5">
            <div>
              <p class="text-sm text-muted">Left for runs</p>
              <p class="text-3xl font-semibold tabular-nums" :class="credit.micros > 0 ? 'text-highlighted' : 'text-error'">{{ formatCredit(credit.micros) }}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="mr-1 text-sm text-muted">Top up</span>
              <UButton v-for="dollars in TOP_UPS" :key="dollars" :label="`$${dollars}`" :aria-label="`Top up $${dollars}`" color="neutral" variant="outline" :loading="starting === dollars" :disabled="starting !== null" @click="topUp(dollars)" />
            </div>
          </div>
          <p class="text-sm text-muted">
            Each run takes what its compute cost<template v-if="credit.marginPercent">, plus {{ credit.marginPercent }}%</template>. While it's going, $0.05 is set aside. You pay on Stripe's page.
          </p>
        </template>
      </section>

      <section v-if="credit.needsCredit || credit.entries.length" class="space-y-4">
        <h2 class="text-lg font-semibold text-highlighted">What changed it</h2>
        <ul v-if="credit.entries.length" class="node-card divide-y divide-default">
          <li v-for="entry in credit.entries" :key="entry.id" class="flex items-center gap-4 px-4 py-3">
            <span class="min-w-0 flex-1 truncate">{{ KINDS[entry.kind] }}<span v-if="entry.definition" class="text-muted"> of {{ entry.definition }}</span></span>
            <span class="text-sm text-muted">{{ entry.isSettled ? formatAgo(entry.createdAt) : "set aside" }}</span>
            <span class="w-24 text-right tabular-nums" :class="entry.micros > 0 ? 'font-semibold text-success' : 'text-highlighted'">{{ formatChange(entry.micros) }}</span>
          </li>
        </ul>
        <p v-else class="node-card px-6 py-12 text-center text-muted">Nothing yet. Top up to start running definitions.</p>
      </section>
    </template>
    <p v-else-if="credit" class="text-muted">Runs are free, so you don't need credit.</p>
  </div>
</template>
