import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import authReducer from './slices/authSlice';
import jdAutomationReducer from './slices/jdAutomationSlice';
import uiReducer from './slices/uiSlice';
import configReducer from './slices/configSlice';
import { baseApi } from './api/baseApi';
import { configListenerMiddleware } from './middleware/configListener';

export const makeStore = () => {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      jdAutomation: jdAutomationReducer,
      ui: uiReducer,
      config: configReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        serializableCheck: false,
      })
        .concat(baseApi.middleware)
        .concat(configListenerMiddleware.middleware),
  });

  setupListeners(store.dispatch);
  return store;
};

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
