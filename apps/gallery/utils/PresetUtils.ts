import type {
  ColorType,
  ThemeColorType,
  TextType,
  ButtonType,
  IconType,
  ChipType,
  VisualType,
  PlacementType,
  LogoType,
  TagType,
  CardSelectType,
  SizeType
} from '@reown/appkit-ui-react-native';

// Local images served from public/ (see staticDirs in .storybook/main.ts), so the stories
// don't depend on remote APIs or project ids
export const walletImagesOptions = [
  'images/wallet-1.svg',
  'images/wallet-2.svg',
  'images/wallet-3.svg',
  'images/wallet-4.svg'
];

export const walletImageSrc = 'images/wallet-1.svg';

export const networkImageSrc = 'images/network.svg';

export const avatarImageSrc = 'images/avatar.svg';

export const wcUri =
  'wc:139520827546986d057472f8bbd7ef0484409458034b61cca59d908563773c7a@2?relay-protocol=irn&symKey=43b5fad11bf07bc8a0aa12231435a4ad3e72e2d1fa257cf191a90ec5b62cb0a';

export const externalLabel = 'www.fireblocks.com';

export const colorOptions: ColorType[] = [
  'accent-100',
  'error-100',
  'fg-100',
  'fg-200',
  'fg-300',
  'inverse-000',
  'inverse-100',
  'success-100'
];

export const themeColorOptions: ThemeColorType[] = [
  'accent-100',
  'accent-090',
  'accent-020',
  'accent-glass-090',
  'accent-glass-080',
  'accent-glass-020',
  'accent-glass-015',
  'accent-glass-010',
  'accent-glass-005',
  'accent-glass-002',
  'fg-100',
  'fg-125',
  'fg-150',
  'fg-175',
  'fg-200',
  'fg-225',
  'fg-250',
  'fg-275',
  'fg-300',
  'bg-100',
  'bg-125',
  'bg-150',
  'bg-175',
  'bg-200',
  'bg-225',
  'bg-250',
  'bg-275',
  'bg-300',
  'gray-glass-001',
  'gray-glass-002',
  'gray-glass-005',
  'gray-glass-010',
  'gray-glass-015',
  'gray-glass-020',
  'gray-glass-025',
  'gray-glass-030',
  'gray-glass-060',
  'gray-glass-080',
  'gray-glass-090'
];

export const textOptions: TextType[] = [
  'medium-title-400',
  'medium-title-500',
  'medium-title-600',
  'small-title-400',
  'small-title-500',
  'small-title-600',
  'large-400',
  'large-500',
  'large-600',
  'medium-400',
  'medium-500',
  'medium-600',
  'paragraph-400',
  'paragraph-500',
  'paragraph-600',
  'small-400',
  'small-500',
  'small-600',
  'tiny-400',
  'tiny-500',
  'tiny-600',
  'micro-600',
  'micro-700'
];

export const buttonOptions: ButtonType[] = ['fill', 'accent', 'shade'];

export const chipOptions: ChipType[] = ['fill', 'shade', 'transparent'];

export const tooltipOptions: PlacementType[] = ['top', 'bottom', 'left', 'right'];

export const tagOptions: TagType[] = ['main', 'shade', 'success', 'error'];

export const iconOptions: IconType[] = [
  'allWallets',
  'apple',
  'arrowBottom',
  'arrowLeft',
  'arrowRight',
  'arrowTop',
  'browser',
  'card',
  'checkmark',
  'chevronBottom',
  'chevronLeft',
  'chevronRight',
  'chevronRightSmall',
  'chevronTop',
  'clock',
  'close',
  'coinPlaceholder',
  'compass',
  'copy',
  'copySmall',
  'cursor',
  'currencyDollar',
  'desktop',
  'disconnect',
  'discord',
  'etherscan',
  'extension',
  'externalLink',
  'facebook',
  'farcaster',
  'farcasterSquare',
  'filters',
  'github',
  'google',
  'helpCircle',
  'infoCircle',
  'email',
  'mobile',
  'more',
  'networkPlaceholder',
  'nftPlaceholder',
  'off',
  'qrCode',
  'refresh',
  'search',
  'settings',
  'swapHorizontal',
  'swapVertical',
  'telegram',
  'twitch',
  'wallet',
  'walletSmall',
  'walletConnect',
  'walletConnectLightBrown',
  'walletPlaceholder',
  'warningCircle'
];

export const visualOptions: VisualType[] = [
  'browser',
  'dao',
  'defi',
  'defiAlt',
  'eth',
  'layers',
  'lock',
  'login',
  'network',
  'nft',
  'noun',
  'profile',
  'system'
];

export const logoOptions: LogoType[] = [
  'apple',
  'discord',
  'facebook',
  'farcaster',
  'github',
  'google',
  'more',
  'telegram',
  'twitch',
  'x'
];

export const cardSelectOptions: CardSelectType[] = ['wallet', 'network'];

export const inputSizeOptions: SizeType[] = ['sm', 'md'];
