/**
 * @file palettePresets.ts
 * @description Built-in preset wallpaper palettes and shared palette interfaces (SRP).
 */

export interface ExtractedPalette {
  primary: string;
  primaryGradientEnd: string;
  accent: string;
  highlight: string;
  card: string;
  surface: string;
  borderAccent: string;
  paletteColors?: string[];
}

export interface PresetBackground {
  id: string;
  name: string;
  subtitle: string;
  previewPrimary: string;
  previewAccent: string;
  previewBg: string;
  darkPalette: ExtractedPalette;
  lightPalette: ExtractedPalette;
}

export const PRESET_BACKGROUNDS: PresetBackground[] = [
  {
    id: 'default',
    name: 'Velvet Plum & Pistachio',
    subtitle: 'Signature plum velvet glass with pistachio & warm bronze',
    previewPrimary: '#DAA5CB',
    previewAccent: '#57CA95',
    previewBg: '#110A14',
    darkPalette: {
      primary: '#DAA5CB',
      primaryGradientEnd: '#C388B2',
      accent: '#D2AA87',
      highlight: '#57CA95',
      card: '#231729',
      surface: '#2A1C31',
      borderAccent: 'rgba(218, 165, 203, 0.42)',
      paletteColors: ['#DAA5CB', '#57CA95', '#D2AA87', '#F27B8E', '#EBB859', '#6CB2EB', '#A78BFA', '#38BDF8'],
    },
    lightPalette: {
      primary: '#6D3B5E',
      primaryGradientEnd: '#532B47',
      accent: '#8E6546',
      highlight: '#1E7A50',
      card: '#FCF7FB',
      surface: '#FDF9FC',
      borderAccent: 'rgba(109, 59, 94, 0.34)',
      paletteColors: ['#6D3B5E', '#1E7A50', '#8E6546', '#B83248', '#9A5F10', '#1D6FA5', '#6D28D9', '#0E7490'],
    },
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian & Champagne Gold',
    subtitle: 'Executive obsidian glass with luminous gold & coral accents',
    previewPrimary: '#E0B454',
    previewAccent: '#FB7185',
    previewBg: '#090D12',
    darkPalette: {
      primary: '#E0B454',
      primaryGradientEnd: '#C49330',
      accent: '#FB7185',
      highlight: '#38BDF8',
      card: 'rgba(17, 23, 33, 0.90)',
      surface: '#111722',
      borderAccent: 'rgba(224, 180, 84, 0.38)',
      paletteColors: ['#E0B454', '#FB7185', '#38BDF8', '#22C55E', '#A78BFA', '#F59E0B', '#2DD4BF', '#818CF8'],
    },
    lightPalette: {
      primary: '#B88918',
      primaryGradientEnd: '#966D10',
      accent: '#E0485A',
      highlight: '#0284C7',
      card: 'rgba(255, 252, 245, 0.94)',
      surface: '#FFFCF6',
      borderAccent: 'rgba(184, 137, 24, 0.42)',
      paletteColors: ['#B88918', '#E0485A', '#0284C7', '#059669', '#7C3AED', '#DB2777', '#0D9488', '#D97706'],
    },
  },
  {
    id: 'emerald-aurora',
    name: 'Emerald Aurora',
    subtitle: 'Prosperity, wealth and lush forest mist tones',
    previewPrimary: '#10B981',
    previewAccent: '#059669',
    previewBg: '#091A14',
    darkPalette: {
      primary: '#10B981',
      primaryGradientEnd: '#059669',
      accent: '#34D399',
      highlight: '#06B6D4',
      card: 'rgba(13, 26, 20, 0.90)',
      surface: '#0F2119',
      borderAccent: 'rgba(16, 185, 129, 0.35)',
      paletteColors: ['#10B981', '#34D399', '#06B6D4', '#059669', '#14B8A6', '#22C55E', '#38BDF8', '#84CC16'],
    },
    lightPalette: {
      primary: '#059669',
      primaryGradientEnd: '#047857',
      accent: '#10B981',
      highlight: '#0D9488',
      card: 'rgba(240, 253, 244, 0.94)',
      surface: '#FFFFFF',
      borderAccent: 'rgba(5, 150, 105, 0.40)',
      paletteColors: ['#059669', '#10B981', '#0D9488', '#047857', '#06B6D4', '#15803D', '#65A30D', '#0284C7'],
    },
  },
  {
    id: 'royal-amethyst',
    name: 'Royal Sovereign',
    subtitle: 'Deep galactic amethyst and electric neon rose',
    previewPrimary: '#8B5CF6',
    previewAccent: '#EC4899',
    previewBg: '#130E20',
    darkPalette: {
      primary: '#8B5CF6',
      primaryGradientEnd: '#7C3AED',
      accent: '#EC4899',
      highlight: '#A855F7',
      card: 'rgba(22, 17, 36, 0.90)',
      surface: '#1A142C',
      borderAccent: 'rgba(139, 92, 246, 0.35)',
      paletteColors: ['#8B5CF6', '#EC4899', '#A855F7', '#7C3AED', '#6366F1', '#D946EF', '#F43F5E', '#3B82F6'],
    },
    lightPalette: {
      primary: '#7C3AED',
      primaryGradientEnd: '#6D28D9',
      accent: '#DB2777',
      highlight: '#9333EA',
      card: 'rgba(250, 245, 255, 0.94)',
      surface: '#FFFFFF',
      borderAccent: 'rgba(124, 58, 237, 0.40)',
      paletteColors: ['#7C3AED', '#DB2777', '#9333EA', '#6D28D9', '#4F46E5', '#C026D3', '#E11D48', '#2563EB'],
    },
  },
  {
    id: 'cyber-cobalt',
    name: 'Cyber Cobalt',
    subtitle: 'Precision high-tech cyan, sapphire and deep ocean',
    previewPrimary: '#38BDF8',
    previewAccent: '#6366F1',
    previewBg: '#091322',
    darkPalette: {
      primary: '#38BDF8',
      primaryGradientEnd: '#0284C7',
      accent: '#6366F1',
      highlight: '#06B6D4',
      card: 'rgba(14, 23, 40, 0.90)',
      surface: '#111B30',
      borderAccent: 'rgba(56, 189, 248, 0.35)',
      paletteColors: ['#38BDF8', '#6366F1', '#06B6D4', '#0284C7', '#818CF8', '#0EA5E9', '#A855F7', '#2DD4BF'],
    },
    lightPalette: {
      primary: '#0284C7',
      primaryGradientEnd: '#0369A1',
      accent: '#4F46E5',
      highlight: '#0891B2',
      card: 'rgba(240, 249, 255, 0.94)',
      surface: '#FFFFFF',
      borderAccent: 'rgba(2, 132, 199, 0.40)',
      paletteColors: ['#0284C7', '#4F46E5', '#0891B2', '#0369A1', '#6366F1', '#0284C7', '#7C3AED', '#0D9488'],
    },
  },
  {
    id: 'sunset-amber',
    name: 'Sunset Velvet',
    subtitle: 'Warm horizon terracotta, bright amber and crimson embers',
    previewPrimary: '#F59E0B',
    previewAccent: '#EF4444',
    previewBg: '#1F120A',
    darkPalette: {
      primary: '#F59E0B',
      primaryGradientEnd: '#D97706',
      accent: '#EF4444',
      highlight: '#FB923C',
      card: 'rgba(28, 18, 12, 0.90)',
      surface: '#241710',
      borderAccent: 'rgba(245, 158, 11, 0.35)',
      paletteColors: ['#F59E0B', '#EF4444', '#FB923C', '#D97706', '#F43F5E', '#EA580C', '#EAB308', '#B45309'],
    },
    lightPalette: {
      primary: '#D97706',
      primaryGradientEnd: '#B45309',
      accent: '#DC2626',
      highlight: '#EA580C',
      card: 'rgba(255, 247, 237, 0.94)',
      surface: '#FFFFFF',
      borderAccent: 'rgba(217, 119, 6, 0.40)',
      paletteColors: ['#D97706', '#DC2626', '#EA580C', '#B45309', '#E11D48', '#C2410C', '#CA8A04', '#9A3412'],
    },
  },
  {
    id: 'golden-champagne',
    name: 'Gilded Champagne',
    subtitle: 'Warm gold and silk archive palette',
    previewPrimary: '#FBBF24',
    previewAccent: '#F43F5E',
    previewBg: '#1B170B',
    darkPalette: {
      primary: '#FBBF24',
      primaryGradientEnd: '#EAB308',
      accent: '#F43F5E',
      highlight: '#F59E0B',
      card: 'rgba(27, 23, 14, 0.90)',
      surface: '#221D12',
      borderAccent: 'rgba(251, 191, 36, 0.35)',
      paletteColors: ['#FBBF24', '#F43F5E', '#F59E0B', '#EAB308', '#FB7185', '#F97316', '#FCD34D', '#D97706'],
    },
    lightPalette: {
      primary: '#CA8A04',
      primaryGradientEnd: '#A16207',
      accent: '#E11D48',
      highlight: '#D97706',
      card: 'rgba(254, 252, 232, 0.94)',
      surface: '#FFFFFF',
      borderAccent: 'rgba(202, 138, 4, 0.40)',
      paletteColors: ['#CA8A04', '#E11D48', '#D97706', '#A16207', '#F43F5E', '#EA580C', '#EAB308', '#B45309'],
    },
  },
];
