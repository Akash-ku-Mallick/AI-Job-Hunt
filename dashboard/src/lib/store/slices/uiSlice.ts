import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface UiState {
  healthCheckDismissed: boolean;
}

const initialState: UiState = {
  healthCheckDismissed: false,
};

export const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    dismissHealthCheck: (state) => {
      state.healthCheckDismissed = true;
    },
    resetHealthCheck: (state) => {
      state.healthCheckDismissed = false;
    },
  },
});

export const { dismissHealthCheck, resetHealthCheck } = uiSlice.actions;

export default uiSlice.reducer;
