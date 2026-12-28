'use client';

// Home page: the two free daily-use tools, PYQ Samagra (previous year questions) and Orbit360 (current affairs).

import { FreeToolsHeading, OrbitCard, SamagraCard } from './FreeToolsCards';

export default function FreeToolsShowcase() {
  return (
    <section className="max-w-8xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-12 sm:pb-20">
      <FreeToolsHeading className="mb-6 sm:mb-10" />
      <div className="grid gap-5 lg:gap-8 lg:grid-cols-2">
        <SamagraCard />
        <OrbitCard />
      </div>
    </section>
  );
}
