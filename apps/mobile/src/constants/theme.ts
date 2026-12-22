import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#101E48',
    textSecondary: '#566580',
    background: '#F4F7FD',

    surface: '#FFFFFF',
    backgroundElement: '#E8EEF9',
    backgroundSelected: '#DCE4FF',
    border: '#DCE4F2',
    placeholder: '#697694',

    shadow: '#142B71',

    primary: '#173DBD',
    onPrimary: '#FFFFFF',
    primarySoft: '#E3EBFF',
    accent: '#00766D',
    accentSoft: '#D7F6EE',
    highlight: '#C74232',
    highlightSoft: '#FFE7DE',

    cta: '#173DBD',
    onCta: '#FFFFFF',
    danger: '#BA293E',
  },
  dark: {
    text: '#F2F6FF',
    textSecondary: '#AABBD8',
    background: '#09132C',
    surface: '#121F40',
    backgroundElement: '#1C2D52',
    backgroundSelected: '#283C68',
    border: '#2B4166',
    placeholder: '#A2B3CE',
    shadow: '#000617',

    primary: '#9FBDFF',
    onPrimary: '#0A1B50',
    primarySoft: '#203869',
    accent: '#66E4CB',
    accentSoft: '#103F48',
    highlight: '#FFAC91',
    highlightSoft: '#552C36',
    cta: '#345DED',
    onCta: '#FFFFFF',
    danger: '#FF96A4',
  },
} as const;

/** Fotoğrafın üzerine binen yazı ve etiketler; fotoğraf her temada aynı göründüğü için sabit. */
export const OnPhoto = {
  scrim: 'rgba(6, 18, 53, 0.55)',
  text: '#FFFFFF',
  textSoft: 'rgba(255, 255, 255, 0.85)',
  rating: '#FFD9D4',
  badge: 'rgba(255, 255, 255, 0.9)',
  badgeText: '#173DBD',
} as const;

/** Takvimdeki rotalar: ilk renk kullanıcının, diğerleri birlikte gösterilen kişilerin. */
export const RouteColors = {
  light: ['#D9827F', '#173DBD', '#5E84B5', '#B98A2F'],
  dark: ['#EBA9A6', '#A7C2AE', '#9DBDE6', '#E3C075'],
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 790;

/**
 * Ekran içeriğini en fazla MaxContentWidth genişlikte ortalar. Telefonda etkisizdir;
 * web ve tablette fotoğrafların ve kartların pencere boyunca devleşmesini önler.
 */
export const ContentColumn = {
  width: '100%',
  maxWidth: MaxContentWidth,
  alignSelf: 'center',
} as const;

export const Radius = {
  small: 12,
  medium: 18,
  large: 24,
  pill: 999,
} as const;

/** Başlıklar için yumuşak hatlı Nunito; yüklenmesi app/_layout.tsx'te. */
export const DisplayFamily = 'Nunito_800ExtraBold';

/** Gövde yazısı Nunito'nun ağırlıkları; yüklenmeleri app/_layout.tsx'te. */
export const BodyFamily = {
  500: 'Nunito_500Medium',
  600: 'Nunito_600SemiBold',
  700: 'Nunito_700Bold',
  800: 'Nunito_800ExtraBold',
} as const;
