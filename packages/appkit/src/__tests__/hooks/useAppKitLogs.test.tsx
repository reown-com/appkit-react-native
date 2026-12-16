import { act, renderHook } from '@testing-library/react-native';
import React from 'react';
import { LogController, OptionsController } from '@reown/appkit-core-react-native';
import { useAppKitLogs } from '../../hooks/useAppKitLogs';
import { AppKitContext } from '../../AppKitContext';
import type { AppKit } from '../../AppKit';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AppKitContext.Provider value={{ appKit: {} as AppKit }}>{children}</AppKitContext.Provider>
);

describe('useAppKitLogs', () => {
  beforeEach(() => {
    // Logs are only kept in debug mode
    OptionsController.setDebug(true);
    LogController.clearLogs();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    OptionsController.setDebug(false);
    LogController.clearLogs();
    jest.restoreAllMocks();
  });

  it('re-renders with new logs grouped by level, and empties them on clearLogs', async () => {
    const { result } = renderHook(() => useAppKitLogs(), { wrapper });

    await act(async () => {
      LogController.sendError(new Error('Connection failed'), 'AppKit.ts', 'connect');
      LogController.sendWarn('Slow relay', 'AppKit.ts', 'connect');
    });

    expect(result.current.logs).toHaveLength(2);
    expect(result.current.errorLogs.map(log => log.message)).toEqual(['Connection failed']);
    expect(result.current.warningLogs.map(log => log.message)).toEqual(['Slow relay']);
    expect(result.current.infoLogs).toEqual([]);

    await act(async () => {
      result.current.clearLogs();
    });

    expect(result.current.logs).toEqual([]);
    expect(result.current.errorLogs).toEqual([]);
  });
});
