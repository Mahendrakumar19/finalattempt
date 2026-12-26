'use client';

import { Toaster as SileoToaster } from 'sileo';
import 'sileo/styles.css';
import { useTheme } from '@/context/ThemeContext';

/** Toasts from utils/notify; follows the site's light/dark switch */
export default function GlobalToaster() {
  const { theme } = useTheme();
  return <SileoToaster position="top-right" offset={{ top: 80, right: 16 }} theme={theme === 'dark' ? 'dark' : 'light'} />;
}
