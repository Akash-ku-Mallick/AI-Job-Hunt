import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import authReducer from './slices/authSlice';
import jdAutomationReducer from './slices/jdAutomationSlice';
import uiReducer from './slices/uiSlice';
import { baseApi } from './api/baseApi';

export const makeStore = () => {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      jdAutomation: jdAutomationReducer,
      ui: uiReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
      }).concat(baseApi.middleware),
  });

  setupListeners(store.dispatch);
  return store;
};

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
