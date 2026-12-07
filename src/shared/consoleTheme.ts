export interface ConsoleTheme {
  accent: string;
  accentSoft: string;
  tint: string;
}

const DEFAULT_THEME: ConsoleTheme = {
  accent: '#52e09d',
  accentSoft: 'rgba(82, 224, 157, 0.15)',
  tint: 'rgba(82, 224, 157, 0.08)',
};

interface ConsoleRule {
  keywords: string[];
  theme: ConsoleTheme;
}

const CONSOLE_THEMES: ConsoleRule[] = [
  {
    keywords: ['snes', 'super nintendo', 'super famicom'],
    theme: {
      accent: '#b49bff',
      accentSoft: 'rgba(180, 155, 255, 0.16)',
      tint: 'rgba(155, 120, 255, 0.1)',
    },
  },
  {
    keywords: ['nes', 'famicom'],
    theme: {
      accent: '#ff7b7b',
      accentSoft: 'rgba(255, 123, 123, 0.16)',
      tint: 'rgba(244, 88, 88, 0.1)',
    },
  },
  {
    keywords: ['game boy advance', 'gba'],
    theme: {
      accent: '#8da2fb',
      accentSoft: 'rgba(141, 162, 251, 0.16)',
      tint: 'rgba(102, 126, 234, 0.1)',
    },
  },
  {
    keywords: ['game boy', 'gb', 'gbc'],
    theme: {
      accent: '#a3e635',
      accentSoft: 'rgba(163, 230, 53, 0.15)',
      tint: 'rgba(132, 204, 22, 0.09)',
    },
  },
  {
    keywords: ['nintendo 64', 'n64'],
    theme: {
      accent: '#34d399',
      accentSoft: 'rgba(52, 211, 153, 0.16)',
      tint: 'rgba(16, 185, 129, 0.09)',
    },
  },
  {
    keywords: ['nintendo ds', 'nds', 'dsi', '3ds'],
    theme: {
      accent: '#67e8f9',
      accentSoft: 'rgba(103, 232, 249, 0.15)',
      tint: 'rgba(34, 211, 238, 0.09)',
    },
  },
  {
    keywords: ['gamecube', 'wii'],
    theme: {
      accent: '#a78bfa',
      accentSoft: 'rgba(167, 139, 250, 0.16)',
      tint: 'rgba(139, 92, 246, 0.1)',
    },
  },
  {
    keywords: ['playstation 2', 'ps2', 'psp', 'playstation portable'],
    theme: {
      accent: '#60a5fa',
      accentSoft: 'rgba(96, 165, 250, 0.16)',
      tint: 'rgba(59, 130, 246, 0.1)',
    },
  },
  {
    keywords: ['playstation', 'ps1', 'psx'],
    theme: {
      accent: '#7dd3fc',
      accentSoft: 'rgba(125, 211, 252, 0.16)',
      tint: 'rgba(56, 189, 248, 0.09)',
    },
  },
  {
    keywords: ['mega drive', 'genesis', 'master system', 'saturn', 'sega cd', '32x', 'game gear'],
    theme: {
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.16)',
      tint: 'rgba(14, 165, 233, 0.1)',
    },
  },
  {
    keywords: ['dreamcast'],
    theme: {
      accent: '#fb923c',
      accentSoft: 'rgba(251, 146, 60, 0.16)',
      tint: 'rgba(249, 115, 22, 0.1)',
    },
  },
  {
    keywords: ['arcade', 'neo geo', 'mame', 'fbneo'],
    theme: {
      accent: '#fbbf24',
      accentSoft: 'rgba(251, 191, 36, 0.16)',
      tint: 'rgba(245, 158, 11, 0.09)',
    },
  },
  {
    keywords: ['pc engine', 'turbografx'],
    theme: {
      accent: '#f472b6',
      accentSoft: 'rgba(244, 114, 182, 0.16)',
      tint: 'rgba(236, 72, 153, 0.09)',
    },
  },
];

/**
 * Resolves a subtle accent and ambient glass tint based on the active console name.
 */
export function getConsoleTheme(consoleName?: string | null): ConsoleTheme {
  if (!consoleName) return DEFAULT_THEME;
  const normalized = consoleName.trim().toLowerCase();
  for (const rule of CONSOLE_THEMES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      return rule.theme;
    }
  }
  return DEFAULT_THEME;
}
