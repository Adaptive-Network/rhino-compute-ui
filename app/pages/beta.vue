<script setup lang="ts">
/** Where new people register. Joining a course on its page registers them too. */
// @lat: [[accounts#Accounts#Beta]]
usePage("Join the beta");
const { user } = useUser();
const route = useRoute();
const { data: beta, error } = await useFetch("/api/beta", { key: "beta", getCachedData: () => undefined });
const next = String(route.query.next ?? "/library");
const goOn = async () => navigateTo(/^\/(?![/\\])/.test(next) ? next : "/library");
</script>

<template>
  <div class="mx-auto max-w-md space-y-6 py-8">
    <div class="space-y-2">
      <h1 class="text-3xl font-semibold text-highlighted">Learn computational design in your browser</h1>
      <p class="text-muted">Take courses with a Grasshopper editor in every exercise, or make your own. There is nothing to install.</p>
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :description="errorText(error)" />
    <div v-else class="node-card space-y-4 p-6">
      <template v-if="user">
        <p>You're in already, as {{ user.email ?? "the user of this computer" }}.</p>
        <UButton to="/library" label="Find a course" trailing-icon="i-lucide-arrow-right" />
      </template>
      <SignInForm v-else-if="beta?.isOpen" heading="h2" title="Join the beta" label="Join the beta" :on-done="goOn" />
      <template v-else>
        <h2 class="text-xl font-semibold text-highlighted">{{ beta?.isFull ? "The beta is full" : "The beta isn't open" }}</h2>
        <p class="text-muted">{{ beta?.isFull ? "All places are taken at the moment. Look again later." : "New people can't register at the moment." }} You can still look at what is in the courses.</p>
        <UButton to="/library" label="Look at the courses" color="neutral" variant="outline" />
      </template>
    </div>
    <p v-if="!user" class="text-sm text-muted">Do you have an account? <NuxtLink to="/sign-in" class="underline">Sign in</NuxtLink></p>
  </div>
</template>
