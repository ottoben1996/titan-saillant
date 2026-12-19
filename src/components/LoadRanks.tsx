import type { ComponentProps } from 'react';
import { lazy, Suspense } from 'react';

const Panel = lazy(() => import('./LoadRanksPanel'));

export function LoadRanks(props: ComponentProps<typeof Panel>) {
  return (
    <Suspense fallback={null}>
      <Panel {...props} />
    </Suspense>
  );
}
