import { act, renderHook } from '@testing-library/react-native';
import React from 'react';
import { ThemeController } from '@reown/appkit-core-react-native';
import { useAppKitTheme } from '../../hooks/useAppKitTheme';
import { AppKitContext } from '../../AppKitContext';
import type { AppKit } from '../../AppKit';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AppKitContext.Provider value={{ appKit: {} as AppKit }}>{children}</AppKitContext.Provider>
);

describe('useAppKitTheme', () => {
  beforeEach(() => {
    ThemeController.setDefaultThemeMode(undefined);
    ThemeController.setSystemThemeMode(undefined);
    ThemeController.setThemeVariables(undefined);
  });

  it('switches the theme mode and re-renders with it', async () => {
    const { result } = renderHook(() => useAppKitTheme(), { wrapper });

    expect(result.current.themeMode).toBe('light');

    await act(async () => {
      result.current.setThemeMode('dark');
    });

    expect(result.current.themeMode).toBe('dark');
  });

  it('re-renders with the new theme variables', async () => {
    const { result } = renderHook(() => useAppKitTheme(), { wrapper });

    await act(async () => {
      result.current.setThemeVariables({ accent: '#00BB7F' });
    });

    expect(result.current.themeVariables).toEqual({ accent: '#00BB7F' });
  });
});
