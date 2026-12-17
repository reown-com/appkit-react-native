import { resetControllers } from '@shared-jest-setup';
import {
  OnRampController,
  BlockchainApiController,
  ConstantsUtil,
  CoreHelperUtil
} from '../../index';
import { StorageUtil } from '../../utils/StorageUtil';
import { EventsController } from '../../controllers/EventsController';
import type {
  OnRampCountry,
  OnRampQuote,
  OnRampFiatCurrency,
  OnRampCryptoCurrency,
  OnRampPaymentMethod,
  OnRampServiceProvider
} from '@reown/appkit-common-react-native';

// Mock dependencies
jest.mock('../../utils/StorageUtil');
jest.mock('../../controllers/BlockchainApiController', () => ({
  BlockchainApiController: {
    fetchOnRampCountries: jest.fn(),
    fetchOnRampServiceProviders: jest.fn(),
    fetchOnRampPaymentMethods: jest.fn(),
    fetchOnRampFiatCurrencies: jest.fn(),
    fetchOnRampCryptoCurrencies: jest.fn(),
    fetchOnRampFiatLimits: jest.fn(),
    fetchOnRampCountriesDefaults: jest.fn(),
    getOnRampQuotes: jest.fn()
  }
}));
jest.mock('../../controllers/EventsController', () => ({
  EventsController: {
    sendEvent: jest.fn()
  }
}));
jest.mock('../../controllers/ConnectionsController', () => ({
  ConnectionsController: {
    state: {
      activeNetwork: { caipNetworkId: 'eip155:1' },
      activeAddress: 'eip155:1:0x1234567890123456789012345678901234567890'
    }
  }
}));

const mockCountry: OnRampCountry = {
  countryCode: 'US',
  flagImageUrl: 'https://flagcdn.com/w20/us.png',
  name: 'United States'
};

const mockCountry2: OnRampCountry = {
  countryCode: 'AR',
  flagImageUrl: 'https://flagcdn.com/w20/ar.png',
  name: 'Argentina'
};

const mockPaymentMethod: OnRampPaymentMethod = {
  logos: { dark: 'dark-logo.png', light: 'light-logo.png' },
  name: 'Credit Card',
  paymentMethod: 'CREDIT_DEBIT_CARD',
  paymentType: 'card'
};

const mockFiatCurrency: OnRampFiatCurrency = {
  currencyCode: 'USD',
  name: 'US Dollar',
  symbolImageUrl: 'https://flagcdn.com/w20/us.png'
};

const mockFiatCurrency2: OnRampFiatCurrency = {
  currencyCode: 'ARS',
  name: 'Argentine Peso',
  symbolImageUrl: 'https://flagcdn.com/w20/ar.png'
};

const mockServiceProvider: OnRampServiceProvider = {
  name: 'Moonpay',
  logos: {
    dark: 'dark-logo.png',
    light: 'light-logo.png',
    darkShort: 'dark-logo.png',
    lightShort: 'light-logo.png'
  },
  categories: [],
  categoryStatuses: {
    additionalProp: ''
  },
  serviceProvider: 'Moonpay',
  status: 'active',
  websiteUrl: 'https://moonpay.com'
};

const mockCryptoCurrency: OnRampCryptoCurrency = {
  currencyCode: 'ETH',
  name: 'Ethereum',
  chainCode: 'ETH',
  chainName: 'Ethereum',
  chainId: '1',
  contractAddress: null,
  symbolImageUrl: 'https://example.com/eth.png'
};

const mockQuote: OnRampQuote = {
  countryCode: 'US',
  customerScore: 10,
  destinationAmount: 0.1,
  destinationAmountWithoutFees: 0.11,
  destinationCurrencyCode: 'ETH',
  exchangeRate: 1800,
  fiatAmountWithoutFees: 180,
  lowKyc: true,
  networkFee: 0.01,
  paymentMethodType: 'CREDIT_DEBIT_CARD',
  serviceProvider: 'Moonpay',
  sourceAmount: 200,
  sourceAmountWithoutFees: 180,
  sourceCurrencyCode: 'USD',
  totalFee: 20,
  transactionFee: 19,
  transactionType: 'BUY'
};

// Reset mocks and state before each test
beforeEach(() => {
  // Reset implementations too, so a mockResolvedValue from one test can't leak into the next
  jest.resetAllMocks();
  // Empty storage caches by default, so the controller falls through to the API mocks
  (StorageUtil.getOnRampFiatCurrencies as jest.Mock).mockResolvedValue([]);
  (StorageUtil.getOnRampFiatLimits as jest.Mock).mockResolvedValue([]);
});

afterEach(() => {
  jest.restoreAllMocks();
  resetControllers();
});

// -- Tests --------------------------------------------------------------------
describe('OnRampController', () => {
  describe('loadOnRampData', () => {
    it('should load initial onramp data and set loading states correctly', async () => {
      // Mock API responses
      (BlockchainApiController.fetchOnRampCountries as jest.Mock).mockResolvedValue([mockCountry]);
      (BlockchainApiController.fetchOnRampServiceProviders as jest.Mock).mockResolvedValue([
        mockServiceProvider
      ]);
      (BlockchainApiController.fetchOnRampPaymentMethods as jest.Mock).mockResolvedValue([
        mockPaymentMethod
      ]);
      (BlockchainApiController.fetchOnRampFiatCurrencies as jest.Mock).mockResolvedValue([
        mockFiatCurrency
      ]);
      (BlockchainApiController.fetchOnRampCryptoCurrencies as jest.Mock).mockResolvedValue([
        mockCryptoCurrency
      ]);
      (StorageUtil.getOnRampCountries as jest.Mock).mockResolvedValue([]);
      (StorageUtil.getOnRampServiceProviders as jest.Mock).mockResolvedValue([]);
      (StorageUtil.getOnRampFiatLimits as jest.Mock).mockResolvedValue([]);
      (StorageUtil.getOnRampFiatCurrencies as jest.Mock).mockResolvedValue([]);
      (StorageUtil.getOnRampPreferredCountry as jest.Mock).mockResolvedValue(null);
      (StorageUtil.getOnRampPreferredFiatCurrency as jest.Mock).mockResolvedValue(null);

      // Execute
      expect(OnRampController.state.initialLoading).toBeUndefined();
      await OnRampController.loadOnRampData();

      // Verify
      expect(OnRampController.state.initialLoading).toBe(false);
      expect(OnRampController.state.countries).toEqual([mockCountry]);
      expect(OnRampController.state.selectedCountry).toEqual(mockCountry);
      expect(OnRampController.state.serviceProviders).toEqual([mockServiceProvider]);
      expect(OnRampController.state.paymentMethods).toEqual([mockPaymentMethod]);
      expect(OnRampController.state.paymentCurrencies).toEqual([mockFiatCurrency]);
      expect(OnRampController.state.purchaseCurrencies).toEqual([mockCryptoCurrency]);
      // The active network is eip155:1, so its native currency is preselected
      expect(OnRampController.state.purchaseCurrency).toEqual(mockCryptoCurrency);
      expect(OnRampController.state.error).toBeUndefined();
    });

    it('should handle errors during data loading', async () => {
      // Set up all API calls to resolve but fetchCountries to fail
      (BlockchainApiController.fetchOnRampCountries as jest.Mock).mockRejectedValue(
        new Error('Network error')
      );
      (StorageUtil.getOnRampCountries as jest.Mock).mockResolvedValue([]);

      // Mock other API calls to return empty arrays to avoid additional errors
      (BlockchainApiController.fetchOnRampServiceProviders as jest.Mock).mockResolvedValue([]);
      (StorageUtil.getOnRampServiceProviders as jest.Mock).mockResolvedValue([]);
      (BlockchainApiController.fetchOnRampPaymentMethods as jest.Mock).mockResolvedValue([]);
      (BlockchainApiController.fetchOnRampCryptoCurrencies as jest.Mock).mockResolvedValue([]);
      (BlockchainApiController.fetchOnRampFiatCurrencies as jest.Mock).mockResolvedValue([]);
      (BlockchainApiController.fetchOnRampFiatLimits as jest.Mock).mockResolvedValue([]);

      await OnRampController.loadOnRampData();

      expect(OnRampController.state.error?.type).toBe(
        ConstantsUtil.ONRAMP_ERROR_TYPES.FAILED_TO_LOAD_COUNTRIES
      );
      expect(OnRampController.state.initialLoading).toBe(false);
    });
  });

  describe('setSelectedCountry', () => {
    // US defaults to USD and AR to ARS
    const loadTwoCountries = async () => {
      (StorageUtil.getOnRampCountries as jest.Mock).mockResolvedValue([]);
      (StorageUtil.getOnRampCountriesDefaults as jest.Mock).mockResolvedValue([]);
      jest.spyOn(CoreHelperUtil, 'getCountryFromTimezone').mockReturnValue('US');
      (BlockchainApiController.fetchOnRampCountries as jest.Mock).mockResolvedValue([
        mockCountry,
        mockCountry2
      ]);
      (BlockchainApiController.fetchOnRampFiatCurrencies as jest.Mock).mockResolvedValue([
        mockFiatCurrency,
        mockFiatCurrency2
      ]);
      (BlockchainApiController.fetchOnRampCountriesDefaults as jest.Mock).mockResolvedValue([
        { countryCode: 'US', defaultCurrencyCode: 'USD', defaultPaymentMethods: [] },
        { countryCode: 'AR', defaultCurrencyCode: 'ARS', defaultPaymentMethods: [] }
      ]);

      await OnRampController.loadOnRampData();

      expect(OnRampController.state.selectedCountry).toEqual(mockCountry);
      expect(OnRampController.state.paymentCurrency).toEqual(mockFiatCurrency);
    };

    it("should switch to the new country's default currency", async () => {
      await loadTwoCountries();

      await OnRampController.setSelectedCountry(mockCountry2);

      expect(OnRampController.state.selectedCountry).toEqual(mockCountry2);
      expect(OnRampController.state.paymentCurrency).toEqual(mockFiatCurrency2);
    });

    it('should keep the currency when updateCurrency is false', async () => {
      await loadTwoCountries();

      await OnRampController.setSelectedCountry(mockCountry2, false);

      expect(OnRampController.state.selectedCountry).toEqual(mockCountry2);
      expect(OnRampController.state.paymentCurrency).toEqual(mockFiatCurrency);
    });
  });

  describe('setPaymentAmount', () => {
    it('should update payment amount correctly', () => {
      // Execute with number
      OnRampController.setPaymentAmount(100);
      expect(OnRampController.state.paymentAmount).toBe(100);

      // Execute with string
      OnRampController.setPaymentAmount('200');
      expect(OnRampController.state.paymentAmount).toBe(200);

      // Execute with undefined
      OnRampController.setPaymentAmount();
      expect(OnRampController.state.paymentAmount).toBeUndefined();
    });
  });

  describe('getQuotes', () => {
    it('requests quotes for the selected country, currencies, amount and wallet', async () => {
      (BlockchainApiController.fetchOnRampPaymentMethods as jest.Mock).mockResolvedValue([
        mockPaymentMethod
      ]);
      (BlockchainApiController.fetchOnRampCryptoCurrencies as jest.Mock).mockResolvedValue([
        mockCryptoCurrency
      ]);
      const lowScoreQuote = { ...mockQuote, serviceProvider: 'Other', customerScore: 1 };
      (BlockchainApiController.getOnRampQuotes as jest.Mock).mockResolvedValue([
        lowScoreQuote,
        mockQuote
      ]);

      // Loads the country's payment methods and crypto currencies
      await OnRampController.setSelectedCountry(mockCountry);
      OnRampController.setPaymentCurrency(mockFiatCurrency);
      OnRampController.setPaymentAmount(100);

      await OnRampController.getQuotes();

      expect(BlockchainApiController.getOnRampQuotes).toHaveBeenCalledWith(
        expect.objectContaining({
          countryCode: 'US',
          sourceAmount: 100,
          sourceCurrencyCode: 'USD',
          destinationCurrencyCode: 'ETH',
          walletAddress: '0x1234567890123456789012345678901234567890'
        }),
        expect.anything()
      );
      expect(OnRampController.state.quotesLoading).toBe(false);
      // Sorted by customer score, best first
      expect(OnRampController.state.quotes).toEqual([mockQuote, lowScoreQuote]);
      expect(OnRampController.state.selectedQuote).toEqual(mockQuote);
    });

    it('should handle quotes fetch error', async () => {
      // Setup
      OnRampController.setSelectedCountry(mockCountry);
      OnRampController.setSelectedPaymentMethod(mockPaymentMethod);
      OnRampController.setPaymentCurrency(mockFiatCurrency);
      OnRampController.setPurchaseCurrency(mockCryptoCurrency);
      OnRampController.setPaymentAmount(10);

      // Mock API error
      (BlockchainApiController.getOnRampQuotes as jest.Mock).mockRejectedValue({
        message: 'Amount too low',
        code: ConstantsUtil.ONRAMP_ERROR_TYPES.AMOUNT_TOO_LOW
      });

      // Execute
      // Set loading to false to allow canGenerateQuote to return true
      OnRampController.state.loading = false;

      // Verify that canGenerateQuote returns true before calling getQuotes
      expect(OnRampController.canGenerateQuote()).toBe(true);

      await OnRampController.getQuotes();

      // Verify
      expect(OnRampController.state.error).toBeDefined();
      expect(OnRampController.state.error?.type).toBe(
        ConstantsUtil.ONRAMP_ERROR_TYPES.AMOUNT_TOO_LOW
      );
      expect(OnRampController.state.quotesLoading).toBe(false);
    });

    describe('when the amount changes while a request is in flight', () => {
      const latestQuote: OnRampQuote = { ...mockQuote, sourceAmount: 5, customerScore: 20 };

      const setupQuoteParams = async () => {
        // setSelectedCountry clears the quotes when it settles, so wait for it
        await OnRampController.setSelectedCountry(mockCountry);
        OnRampController.setSelectedPaymentMethod(mockPaymentMethod);
        OnRampController.setPaymentCurrency(mockFiatCurrency);
        OnRampController.setPurchaseCurrency(mockCryptoCurrency);
        OnRampController.state.loading = false;
      };

      const expectNoBuyFail = () => {
        expect(EventsController.sendEvent).not.toHaveBeenCalledWith(
          expect.objectContaining({ event: 'BUY_FAIL' })
        );
      };

      it('ignores a canceled request whose error is not named AbortError (expo/fetch on Android)', async () => {
        await setupQuoteParams();

        // expo/fetch rejects a canceled request with a plain `Error`
        // ("fetch failed: Fetch request has been canceled"), not an `AbortError`.
        (BlockchainApiController.getOnRampQuotes as jest.Mock)
          .mockImplementationOnce(
            (_body: unknown, signal: AbortSignal) =>
              new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () =>
                  reject(new Error('fetch failed: Fetch request has been canceled'))
                );
              })
          )
          .mockResolvedValueOnce([latestQuote]);

        OnRampController.setPaymentAmount(12);
        const firstRequest = OnRampController.getQuotes();

        OnRampController.setPaymentAmount(5);
        const latestRequest = OnRampController.getQuotes();

        await Promise.all([firstRequest, latestRequest]);

        expect(OnRampController.state.error).toBeUndefined();
        expect(OnRampController.state.quotes).toEqual([latestQuote]);
        expect(OnRampController.state.selectedQuote).toEqual(latestQuote);
        expect(OnRampController.state.quotesLoading).toBe(false);
        expectNoBuyFail();
      });

      it('ignores a canceled request that rejects after the latest request resolved', async () => {
        await setupQuoteParams();

        let rejectFirst: (error: unknown) => void = () => {};
        (BlockchainApiController.getOnRampQuotes as jest.Mock)
          .mockImplementationOnce(
            () =>
              new Promise((_resolve, reject) => {
                rejectFirst = reject;
              })
          )
          .mockResolvedValueOnce([latestQuote]);

        OnRampController.setPaymentAmount(12);
        const firstRequest = OnRampController.getQuotes();

        OnRampController.setPaymentAmount(5);
        await OnRampController.getQuotes();

        rejectFirst({
          message: 'Fetch request has been canceled',
          code: 'ERR_FETCH_REQUEST_CANCELED'
        });
        await firstRequest;

        expect(OnRampController.state.error).toBeUndefined();
        expect(OnRampController.state.quotes).toEqual([latestQuote]);
        expect(OnRampController.state.selectedQuote).toEqual(latestQuote);
        expectNoBuyFail();
      });

      it('does not let a stale response overwrite the quotes of the latest request', async () => {
        await setupQuoteParams();

        let resolveFirst: (quotes: OnRampQuote[]) => void = () => {};
        (BlockchainApiController.getOnRampQuotes as jest.Mock)
          .mockImplementationOnce(
            () =>
              new Promise(resolve => {
                resolveFirst = resolve;
              })
          )
          .mockResolvedValueOnce([latestQuote]);

        OnRampController.setPaymentAmount(12);
        const firstRequest = OnRampController.getQuotes();

        OnRampController.setPaymentAmount(5);
        await OnRampController.getQuotes();

        // The canceled request still resolves (e.g. the response arrived before the cancel)
        resolveFirst([mockQuote]);
        await firstRequest;

        expect(OnRampController.state.quotes).toEqual([latestQuote]);
        expect(OnRampController.state.selectedQuote).toEqual(latestQuote);
        expect(OnRampController.state.error).toBeUndefined();
      });

      it('still reports a real error from the latest request', async () => {
        await setupQuoteParams();

        (BlockchainApiController.getOnRampQuotes as jest.Mock)
          .mockImplementationOnce(
            (_body: unknown, signal: AbortSignal) =>
              new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () =>
                  reject(new Error('fetch failed: Fetch request has been canceled'))
                );
              })
          )
          .mockRejectedValueOnce({
            message: 'Amount too low',
            code: ConstantsUtil.ONRAMP_ERROR_TYPES.AMOUNT_TOO_LOW
          });

        OnRampController.setPaymentAmount(12);
        const firstRequest = OnRampController.getQuotes();

        OnRampController.setPaymentAmount(1);
        const latestRequest = OnRampController.getQuotes();

        await Promise.all([firstRequest, latestRequest]);

        expect(OnRampController.state.error?.type).toBe(
          ConstantsUtil.ONRAMP_ERROR_TYPES.AMOUNT_TOO_LOW
        );
        expect(OnRampController.state.quotes).toEqual([]);
        expect(OnRampController.state.quotesLoading).toBe(false);
        const buyFailEvents = (EventsController.sendEvent as jest.Mock).mock.calls.filter(
          ([event]) => event.event === 'BUY_FAIL'
        );
        expect(buyFailEvents).toHaveLength(1);
        expect(buyFailEvents[0][0].properties.message).toBe('Amount too low');
      });
    });
  });

  describe('canGenerateQuote', () => {
    it('should return false when any required field is missing', () => {
      // Missing country
      OnRampController.state.selectedCountry = undefined;
      OnRampController.state.selectedPaymentMethod = mockPaymentMethod;
      OnRampController.state.paymentCurrency = mockFiatCurrency;
      OnRampController.state.purchaseCurrency = mockCryptoCurrency;
      OnRampController.state.paymentAmount = 100;
      expect(OnRampController.canGenerateQuote()).toBe(false);

      // Missing payment method
      OnRampController.state.selectedCountry = mockCountry;
      OnRampController.state.selectedPaymentMethod = undefined;
      expect(OnRampController.canGenerateQuote()).toBe(false);

      // Missing payment currency
      OnRampController.state.selectedPaymentMethod = mockPaymentMethod;
      OnRampController.state.paymentCurrency = undefined;
      expect(OnRampController.canGenerateQuote()).toBe(false);

      // Missing purchase currency
      OnRampController.state.paymentCurrency = mockFiatCurrency;
      OnRampController.state.purchaseCurrency = undefined;
      expect(OnRampController.canGenerateQuote()).toBe(false);

      // Missing payment amount
      OnRampController.state.purchaseCurrency = mockCryptoCurrency;
      OnRampController.state.paymentAmount = undefined;
      expect(OnRampController.canGenerateQuote()).toBe(false);

      // Payment amount is 0
      OnRampController.state.paymentAmount = 0;
      expect(OnRampController.canGenerateQuote()).toBe(false);
    });
  });
});
