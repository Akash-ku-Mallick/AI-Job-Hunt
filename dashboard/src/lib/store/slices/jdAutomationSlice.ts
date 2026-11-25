import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { ParseResponse } from '@/app/(dashboard)/jd-automation/types';

export interface JdAutomationState {
  followUpJob: ParseResponse | null;
  initialJdText: string;
  initialJdUrl: string;
  autoAnalyzeOnLoad: boolean;
}

const initialState: JdAutomationState = {
  followUpJob: null,
  initialJdText: '',
  initialJdUrl: '',
  autoAnalyzeOnLoad: false,
};

export const jdAutomationSlice = createSlice({
  name: 'jdAutomation',
  initialState,
  reducers: {
    setFollowUpJob: (state, action: PayloadAction<ParseResponse | null>) => {
      state.followUpJob = action.payload;
    },
    setForwardedJob: (
      state,
      action: PayloadAction<{
        followUpJob: ParseResponse;
        initialJdText?: string;
        initialJdUrl?: string;
        autoAnalyzeOnLoad?: boolean;
      }>
    ) => {
      state.followUpJob = action.payload.followUpJob;
      state.initialJdText = action.payload.initialJdText || '';
      state.initialJdUrl = action.payload.initialJdUrl || '';
      state.autoAnalyzeOnLoad = action.payload.autoAnalyzeOnLoad ?? false;
    },
    setInitialJdUrl: (state, action: PayloadAction<string>) => {
      state.initialJdUrl = action.payload;
    },
    setInitialJdText: (state, action: PayloadAction<string>) => {
      state.initialJdText = action.payload;
    },
    clearForwardedJob: (state) => {
      state.followUpJob = null;
      state.autoAnalyzeOnLoad = false;
      state.initialJdText = '';
      state.initialJdUrl = '';
    },
    resetJdAutomationState: () => initialState,
  },
});

export const {
  setFollowUpJob,
  setForwardedJob,
  setInitialJdUrl,
  setInitialJdText,
  clearForwardedJob,
  resetJdAutomationState,
} = jdAutomationSlice.actions;

export default jdAutomationSlice.reducer;
