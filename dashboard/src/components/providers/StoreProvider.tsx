'use client';

import { useRef, useEffect } from 'react';
import { Provider } from 'react-redux';
import { makeStore, AppStore } from '@/lib/store/store';
import { initializeAuth } from '@/lib/store/slices/authSlice';
import { initializeConfig } from '@/lib/store/slices/configSlice';

export default function StoreProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const storeRef = useRef<AppStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = makeStore();
  }

  useEffect(() => {
    if (storeRef.current) {
      storeRef.current.dispatch(initializeAuth());
      storeRef.current.dispatch(initializeConfig());
    }
  }, []);

  return <Provider store={storeRef.current}>{children}</Provider>;
}
