import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  UserSearchConfig,
  DEFAULT_SEARCH_CONFIG,
  DEFAULT_PIPELINE_VISUALIZER,
  PipelineVisualizerConfig,
} from '@/types/configs';
import { configsApi } from '../api/configsApi';

export interface ConfigState {
  config: UserSearchConfig;
  isLoaded: boolean;
}

export const CONFIG_STORAGE_KEY = 'user_search_config';

function mergeVisualizer(
  base?: PipelineVisualizerConfig,
  incoming?: Partial<PipelineVisualizerConfig>
): PipelineVisualizerConfig {
  return {
    ...DEFAULT_PIPELINE_VISUALIZER,
    ...(base || {}),
    ...(incoming || {}),
  };
}

function loadStoredConfig(): UserSearchConfig {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return {
          ...DEFAULT_SEARCH_CONFIG,
          ...parsed,
          selectedSources: {
            ...DEFAULT_SEARCH_CONFIG.selectedSources,
            ...(parsed.selectedSources || {}),
          },
          pipelineVisualizer: mergeVisualizer(
            DEFAULT_SEARCH_CONFIG.pipelineVisualizer,
            parsed.pipelineVisualizer
          ),
          providers: {
            ...DEFAULT_SEARCH_CONFIG.providers,
            ...(parsed.providers || {}),
          },
        };
      }
    } catch (e) {
      console.error('Failed to parse local stored config:', e);
    }
  }
  return DEFAULT_SEARCH_CONFIG;
}

const initialState: ConfigState = {
  config: DEFAULT_SEARCH_CONFIG,
  isLoaded: false,
};

export const configSlice = createSlice({
  name: 'config',
  initialState,
  reducers: {
    initializeConfig: (state) => {
      state.config = loadStoredConfig();
      state.isLoaded = true;
    },
    setSelectedSources: (state, action: PayloadAction<Record<string, boolean>>) => {
      state.config.selectedSources = action.payload;
    },
    toggleSource: (state, action: PayloadAction<string>) => {
      const sourceId = action.payload;
      const current = Boolean(state.config.selectedSources[sourceId]);
      state.config.selectedSources[sourceId] = !current;
    },
    setAutoApply: (state, action: PayloadAction<boolean>) => {
      state.config.autoApply = action.payload;
    },
    setPipelineVisualizer: (state, action: PayloadAction<Partial<PipelineVisualizerConfig>>) => {
      state.config.pipelineVisualizer = mergeVisualizer(state.config.pipelineVisualizer, action.payload);
    },
    setProviderEnabled: (state, action: PayloadAction<{ providerId: string; isEnabled: boolean }>) => {
      const { providerId, isEnabled } = action.payload;
      if (state.config.providers[providerId]) {
        state.config.providers[providerId].isEnabled = isEnabled;
        if (!isEnabled) {
          state.config.selectedSources[providerId] = false;
        }
      }
    },
    resetConfig: (state) => {
      state.config = DEFAULT_SEARCH_CONFIG;
      state.isLoaded = true;
      if (typeof window !== 'undefined') {
        localStorage.removeItem(CONFIG_STORAGE_KEY);
      }
    },
  },
  extraReducers: (builder) => {
    // 1. Unified getUserConfig matchFulfilled
    builder.addMatcher(
      configsApi.endpoints.getUserConfig.matchFulfilled,
      (state, action) => {
        if (action.payload) {
          state.config = {
            ...state.config,
            ...action.payload,
            selectedSources: {
              ...state.config.selectedSources,
              ...(action.payload.selectedSources || {}),
            },
            pipelineVisualizer: mergeVisualizer(
              state.config.pipelineVisualizer,
              action.payload.pipelineVisualizer
            ),
            providers: {
              ...state.config.providers,
              ...(action.payload.providers || {}),
            },
          };
          state.isLoaded = true;
        }
      }
    );

    // 2. Unified updateUserConfig matchFulfilled
    builder.addMatcher(
      configsApi.endpoints.updateUserConfig.matchFulfilled,
      (state, action) => {
        if (action.payload?.config) {
          state.config = {
            ...state.config,
            ...action.payload.config,
            selectedSources: {
              ...state.config.selectedSources,
              ...(action.payload.config.selectedSources || {}),
            },
            pipelineVisualizer: mergeVisualizer(
              state.config.pipelineVisualizer,
              action.payload.config.pipelineVisualizer
            ),
            providers: {
              ...state.config.providers,
              ...(action.payload.config.providers || {}),
            },
          };
        }
      }
    );

    // 3. Provider-specific GET matchers
    builder.addMatcher(
      configsApi.endpoints.getLinkedinConfig.matchFulfilled,
      (state, action) => {
        if (action.payload) {
          state.config.providers.linkedin = action.payload;
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.getIndeedConfig.matchFulfilled,
      (state, action) => {
        if (action.payload) {
          state.config.providers.indeed = action.payload;
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.getHiristConfig.matchFulfilled,
      (state, action) => {
        if (action.payload) {
          state.config.providers.hirist = action.payload;
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.getNaukriConfig.matchFulfilled,
      (state, action) => {
        if (action.payload) {
          state.config.providers.naukri = action.payload;
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.getWellfoundConfig.matchFulfilled,
      (state, action) => {
        if (action.payload) {
          state.config.providers.wellfound = action.payload;
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.getGreenhouseConfig.matchFulfilled,
      (state, action) => {
        if (action.payload) {
          state.config.providers.greenhouse = action.payload;
        }
      }
    );

    // 4. Provider-specific UPDATE matchers
    builder.addMatcher(
      configsApi.endpoints.updateLinkedinConfig.matchFulfilled,
      (state, action) => {
        const updated = (action.payload as any)?.config || action.payload;
        if (updated) {
          state.config.providers.linkedin = { ...state.config.providers.linkedin, ...updated };
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.updateIndeedConfig.matchFulfilled,
      (state, action) => {
        const updated = (action.payload as any)?.config || action.payload;
        if (updated) {
          state.config.providers.indeed = { ...state.config.providers.indeed, ...updated };
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.updateHiristConfig.matchFulfilled,
      (state, action) => {
        const updated = (action.payload as any)?.config || action.payload;
        if (updated) {
          state.config.providers.hirist = { ...state.config.providers.hirist, ...updated };
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.updateNaukriConfig.matchFulfilled,
      (state, action) => {
        const updated = (action.payload as any)?.config || action.payload;
        if (updated) {
          state.config.providers.naukri = { ...state.config.providers.naukri, ...updated };
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.updateWellfoundConfig.matchFulfilled,
      (state, action) => {
        const updated = (action.payload as any)?.config || action.payload;
        if (updated) {
          state.config.providers.wellfound = { ...state.config.providers.wellfound, ...updated };
        }
      }
    );
    builder.addMatcher(
      configsApi.endpoints.updateGreenhouseConfig.matchFulfilled,
      (state, action) => {
        const updated = (action.payload as any)?.config || action.payload;
        if (updated) {
          state.config.providers.greenhouse = { ...state.config.providers.greenhouse, ...updated };
        }
      }
    );
  },
});

export const {
  initializeConfig,
  setSelectedSources,
  toggleSource,
  setAutoApply,
  setPipelineVisualizer,
  setProviderEnabled,
  resetConfig,
} = configSlice.actions;

export default configSlice.reducer;
