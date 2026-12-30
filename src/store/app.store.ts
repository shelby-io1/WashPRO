import { create } from 'zustand';
import type { AppSettings, BusinessSettings, ThemeMode } from '../types/domain';
import { getServices } from '../services/container';

interface AppState {
  dbReady: boolean;
  dbError: string | null;
  themeMode: ThemeMode;
  businessSettings: BusinessSettings | null;
  appSettings: AppSettings | null;
  refreshTick: number;
  setDbReady: (ready: boolean) => void;
  setDbError: (error: string | null) => void;
  hydrateSettings: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  triggerRefresh: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  dbReady: false,
  dbError: null,
  themeMode: 'light',
  businessSettings: null,
  appSettings: null,
  refreshTick: 0,

  setDbReady: (ready) => set({ dbReady: ready }),
  setDbError: (error) => set({ dbError: error }),

  hydrateSettings: async () => {
    const { settingsRepo } = getServices();
    const [businessSettings, appSettings] = await Promise.all([
      settingsRepo.getBusinessSettings(),
      settingsRepo.getAppSettings(),
    ]);
    set({
      businessSettings,
      appSettings,
      themeMode: appSettings.themeMode,
    });
  },

  setThemeMode: async (mode) => {
    set({ themeMode: mode });
    const { settingsRepo } = getServices();
    const updated = await settingsRepo.updateAppSettings({ themeMode: mode });
    set({ appSettings: updated });
  },

  triggerRefresh: () => set((s) => ({ refreshTick: s.refreshTick + 1 })),
}));
