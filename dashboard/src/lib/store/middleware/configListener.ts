import { createListenerMiddleware } from '@reduxjs/toolkit';
import type { RootState } from '../store';
import { CONFIG_STORAGE_KEY } from '../slices/configSlice';

export const configListenerMiddleware = createListenerMiddleware();

/**
 * Listens to any state change affecting `state.config.config`
 * and automatically persists the updated configuration to localStorage.
 */
configListenerMiddleware.startListening({
  predicate: (action, currentState, previousState) => {
    const prevState = previousState as RootState;
    const currState = currentState as RootState;

    const prevConfig = prevState?.config?.config;
    const currConfig = currState?.config?.config;

    return Boolean(currConfig) && currConfig !== prevConfig && Boolean(currState?.config?.isLoaded);
  },
  effect: async (action, listenerApi) => {
    const state = listenerApi.getState() as RootState;
    if (typeof window !== 'undefined' && state.config?.config) {
      try {
        localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(state.config.config));
      } catch (error) {
        console.error('Failed to persist user search config to localStorage via RTK Listener:', error);
      }
    }
  },
});
