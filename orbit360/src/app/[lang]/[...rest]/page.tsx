import { notFound } from 'next/navigation';

// Any address that matches no page shows the site's own 404 inside the normal layout
export default function Unmatched() {
  notFound();
}
