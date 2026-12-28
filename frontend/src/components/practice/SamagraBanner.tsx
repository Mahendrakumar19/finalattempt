'use client';

// The previous year papers page invites readers into PYQ Samagra, with Orbit360 beside it, in the same cards as the home page.

import { OrbitCard, SamagraCard } from '@/components/home/FreeToolsCards';

export default function SamagraBanner() {
  return (
    <section className="grid gap-5 lg:gap-8 lg:grid-cols-2">
      <SamagraCard />
      <OrbitCard />
    </section>
  );
}
