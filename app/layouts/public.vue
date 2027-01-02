<script setup lang="ts">
/** Around pages that visitors can see, until they sign in. See `app/middleware/auth.global.ts`. */
const route = useRoute();
const { user } = useUser();
</script>

<template>
  <div class="relative min-h-dvh">
    <div class="canvas-grid pointer-events-none absolute inset-x-0 top-0 h-88" aria-hidden="true" />
    <header class="relative border-b-2 border-(--outline) bg-default">
      <div class="mx-auto flex w-full max-w-5xl items-center gap-2 px-4 py-2">
        <NuxtLink to="/library" aria-label="Learn Computational Design, library" class="mr-auto"><AppLogo /></NuxtLink>
        <UButton to="/library" label="Courses" color="neutral" variant="ghost" />
        <UButton v-if="user" to="/" label="Your courses" color="neutral" variant="outline" />
        <UButton v-else :to="{ path: '/sign-in', query: { next: route.path === '/beta' ? '/' : route.fullPath } }" label="Sign in" color="neutral" variant="outline" />
      </div>
    </header>
    <main class="relative mx-auto w-full max-w-5xl space-y-6 px-4 py-8"><slot /></main>
  </div>
</template>
