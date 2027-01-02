<script setup lang="ts">
definePageMeta({ layout: false });
useHead({ title: "Sign in" });
const route = useRoute();
const { data: beta } = useFetch("/api/beta", { key: "beta" });
// Only paths of this app: "//example.com" would be another site.
const next = computed(() => {
  const path = String(route.query.next ?? "/");
  return /^\/(?![/\\])/.test(path) ? path : "/";
});
</script>

<template>
  <div class="relative grid min-h-dvh place-items-center px-4">
    <div class="canvas-grid pointer-events-none absolute inset-x-0 top-0 h-88" aria-hidden="true" />
    <main class="node-card relative w-full max-w-sm space-y-6 p-6">
      <AppLogo />
      <SignInForm title="Sign in" label="Email me a code" :on-done="async () => navigateTo(next)" />
      <p class="flex flex-wrap gap-x-4 gap-y-1 border-t border-default pt-4 text-sm">
        <NuxtLink v-if="beta?.isOpen" :to="{ path: '/beta', query: next === '/' ? {} : { next } }" class="underline">Join the beta</NuxtLink>
        <NuxtLink to="/library" class="underline">Look at the courses</NuxtLink>
      </p>
    </main>
  </div>
</template>
