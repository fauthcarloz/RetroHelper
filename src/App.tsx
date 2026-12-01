import { useEffect, useState } from 'react';
import type { RetroHelperSnapshot } from './shared/types';
import { DynamicIsland } from './components/DynamicIsland';

export function App() {
  const [snapshot, setSnapshot] = useState<RetroHelperSnapshot | null>(null);

  useEffect(() => {
    if (!window.retroHelper) return;

    void window.retroHelper.getSnapshot().then(setSnapshot);
    const unsubscribe = window.retroHelper.onSnapshot((next) => {
      setSnapshot(next);
    });

    return unsubscribe;
  }, []);

  if (!snapshot) {
    return null;
  }

  return <DynamicIsland snapshot={snapshot} onRefreshSnapshot={setSnapshot} />;
}
