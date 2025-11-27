'use client';

import React from 'react';
import { useLayoutListener } from '../lib/hooks/useLayout';
import { useThemeListener } from '../lib/hooks/useTheme';

export default function LayoutListener({
  children
}: {
  children: React.ReactNode;
}) {
  useLayoutListener();
  useThemeListener();

  return <>{children}</>;
}
