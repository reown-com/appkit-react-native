import { ErrorUtil } from '../utils/ErrorUtil';

// -- Tests --------------------------------------------------------------------
describe('ErrorUtil.isUserRejectedRequestError', () => {
  it('should detect an EIP-1193 user rejection by its 4001 code, whatever the message', () => {
    expect(ErrorUtil.isUserRejectedRequestError({ code: 4001, message: 'Denied' })).toBe(true);
  });

  it('should detect a rejected session proposal by its 5002 code', () => {
    expect(
      ErrorUtil.isUserRejectedRequestError({ code: 5002, message: 'Methods not approved' })
    ).toBe(true);
  });

  it('should detect a WalletConnect user rejection by its 5000 code, whatever the message', () => {
    expect(ErrorUtil.isUserRejectedRequestError({ code: 5000, message: 'Denied' })).toBe(true);
  });

  it.each([5001, 5003])(
    'should detect the WalletConnect user rejection code %s, whatever the message',
    code => {
      expect(ErrorUtil.isUserRejectedRequestError({ code, message: 'Denied' })).toBe(true);
    }
  );

  it('should detect a rejection thrown as a plain Error by its message', () => {
    expect(ErrorUtil.isUserRejectedRequestError(new Error('User canceled the request'))).toBe(true);
  });

  it.each([
    ['an RPC internal error', { code: -32603, message: 'Internal JSON-RPC error' }],
    ['a plain Error', new Error('Insufficient funds for gas')],
    ['a non-error value', 'Denied']
  ])('should not treat %s as a user rejection', (_, error) => {
    expect(ErrorUtil.isUserRejectedRequestError(error)).toBe(false);
  });
});
