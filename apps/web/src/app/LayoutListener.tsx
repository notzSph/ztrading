'use client';

import React from 'react';
import { useLayoutListener } from '../lib/hooks/useLayout';

export default function LayoutListener({
  children
}: {
  children: React.ReactNode;
}) {
  useLayoutListener();

  return <>{children}</>;
}