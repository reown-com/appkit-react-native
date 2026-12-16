import { renderHook } from '@testing-library/react-native';
import { useAccount } from '../../hooks/useAccount';
import { useAppKit } from '../../hooks/useAppKit';
import { useAppKitEvents, useAppKitEventSubscription } from '../../hooks/useAppKitEvents';
import { useAppKitLogs } from '../../hooks/useAppKitLogs';
import { useAppKitState } from '../../hooks/useAppKitState';
import { useAppKitTheme } from '../../hooks/useAppKitTheme';
import { useProvider } from '../../hooks/useProvider';
import { useWalletInfo } from '../../hooks/useWalletInfo';

describe('public hooks outside AppKitProvider', () => {
  it.each([
    ['useAccount', () => useAccount()],
    ['useAppKit', () => useAppKit()],
    ['useAppKitEvents', () => useAppKitEvents()],
    ['useAppKitEventSubscription', () => useAppKitEventSubscription('CONNECT_SUCCESS', () => {})],
    ['useAppKitLogs', () => useAppKitLogs()],
    ['useAppKitState', () => useAppKitState()],
    ['useAppKitTheme', () => useAppKitTheme()],
    ['useProvider', () => useProvider()],
    ['useWalletInfo', () => useWalletInfo()]
  ])('%s throws a clear error', (_name, hook) => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => renderHook(hook)).toThrow('AppKit instance is not yet available in context.');

    consoleSpy.mockRestore();
  });
});
