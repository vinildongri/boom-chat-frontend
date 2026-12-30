import { createTheme } from '@mui/material/styles';

const AVATAR_PALETTE_DARK = [
  '#00a884',
  '#53bdeb',
  '#e5a93c',
  '#d9777f',
  '#9c89ff',
  '#4dd0a4',
  '#f08c5b',
  '#64b5f6',
  '#c8a2ff',
  '#7ec879',
];

const AVATAR_PALETTE_LIGHT = [
  '#00755c',
  '#0270a3',
  '#9c6500',
  '#a63a45',
  '#5b4bc4',
  '#0f7b62',
  '#b85020',
  '#1f67ad',
  '#7946b8',
  '#2f7a32',
];

/**
 * Returns a deterministic accent color for a username or ID,
 * tuned for strong contrast in the active color mode.
 */
export function getAvatarColor(seed = '', mode = 'dark') {
  const palette = mode === 'light' ? AVATAR_PALETTE_LIGHT : AVATAR_PALETTE_DARK;
  const str = String(seed);
  if (!str) return palette[0];
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length];
}

export function getInitials(name = '') {
  const cleaned = String(name).trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export const THEME_TOKENS = {
  dark: {
    canvas: '#0B141A',
    authCanvas: '#0B141A',
    panel: '#111B21',
    rail: '#202C33',
    surface: '#202C33',
    surfaceHover: '#2A3942',
    surfaceActive: '#2A3942',
    inputBg: '#2A3942',
    bubbleIncoming: '#202C33',
    bubbleIncomingBorder: '#222E35',
    bubbleOutgoing: '#005C4B',
    bubbleOutgoingBorder: '#017561',
    bubbleOutgoingSender: '#9BE5D2',
    bubbleOutgoingTime: 'rgba(233, 237, 239, 0.72)',
    dateChipBg: '#182229',
    typingBg: '#202C33',
    border: '#222E35',
    rowBorder: '#222E35',
    inputBorder: '#2F3D45',
    inputBorderHover: '#4A5B64',
    textPrimary: '#E9EDEF',
    textSecondary: '#8696A0',
    accent: '#00A884',
    accentHover: '#06CF9C',
    accentDark: '#008069',
    accentContrast: '#0B141A',
    accentSoft: 'rgba(0, 168, 132, 0.14)',
    accentSoftHover: 'rgba(0, 168, 132, 0.24)',
    accentBorder: 'rgba(0, 168, 132, 0.36)',
    authButtonBg: '#00A884',
    authButtonHover: '#06CF9C',
    authButtonText: '#0B141A',
    info: '#53BDEB',
    tickRead: '#38BDF8',
    online: '#00D97E',
    warning: '#F5B041',
    danger: '#EF5350',
    dangerSoft: 'rgba(239, 83, 80, 0.12)',
    disabledBg: 'rgba(134, 150, 160, 0.14)',
    neutralSoft: 'rgba(134, 150, 160, 0.14)',
    tooltipBg: '#233138',
    tooltipText: '#E9EDEF',
    avatarText: '#0B141A',
    scrollThumb: 'rgba(134, 150, 160, 0.3)',
    scrollThumbHover: 'rgba(134, 150, 160, 0.5)',
    canvasDot: 'rgba(134, 150, 160, 0.055)',
    canvasAccentDot: 'rgba(0, 168, 132, 0.03)',
    shadow: 'none',
    bubbleShadow: '0 1px 1px rgba(0, 0, 0, 0.22)',
    metaColor: '#111B21',
  },
  light: {
    canvas: '#F0F2F5',
    authCanvas: '#FFFFFF',
    panel: '#FFFFFF',
    rail: '#F0F2F5',
    surface: '#F0F2F5',
    surfaceHover: '#E9ECEF',
    surfaceActive: '#E6F2EF',
    inputBg: '#FFFFFF',
    bubbleIncoming: '#FFFFFF',
    bubbleIncomingBorder: '#D1D5DB',
    bubbleOutgoing: '#D9FDD3',
    bubbleOutgoingBorder: '#B6E7AE',
    bubbleOutgoingSender: '#006E58',
    bubbleOutgoingTime: 'rgba(17, 24, 39, 0.62)',
    dateChipBg: '#FFFFFF',
    typingBg: '#FFFFFF',
    border: '#D1D5DB',
    rowBorder: '#E5E7EB',
    inputBorder: '#D1D5DB',
    inputBorderHover: '#9CA3AF',
    textPrimary: '#111827',
    textSecondary: '#4B5563',
    accent: '#008069',
    accentHover: '#006B58',
    accentDark: '#005C4B',
    accentContrast: '#FFFFFF',
    accentSoft: 'rgba(0, 128, 105, 0.1)',
    accentSoftHover: 'rgba(0, 128, 105, 0.18)',
    accentBorder: 'rgba(0, 128, 105, 0.32)',
    authButtonBg: '#111827',
    authButtonHover: '#1F2937',
    authButtonText: '#FFFFFF',
    info: '#027EB5',
    tickRead: '#0EA5E9',
    online: '#00A86B',
    warning: '#B7791F',
    danger: '#C62828',
    dangerSoft: 'rgba(198, 40, 40, 0.08)',
    disabledBg: 'rgba(75, 85, 99, 0.12)',
    neutralSoft: '#E5E7EB',
    tooltipBg: '#111827',
    tooltipText: '#FFFFFF',
    avatarText: '#FFFFFF',
    scrollThumb: 'rgba(75, 85, 99, 0.25)',
    scrollThumbHover: 'rgba(75, 85, 99, 0.45)',
    canvasDot: 'rgba(17, 24, 39, 0.045)',
    canvasAccentDot: 'rgba(0, 128, 105, 0.035)',
    shadow: 'none',
    bubbleShadow: '0 1px 1px rgba(17, 24, 39, 0.06)',
    metaColor: '#FFFFFF',
  },
};

export function getChatTokens(mode = 'dark') {
  return mode === 'light' ? THEME_TOKENS.light : THEME_TOKENS.dark;
}

export function createAppTheme(mode = 'dark') {
  const safeMode = mode === 'light' ? 'light' : 'dark';
  const tokens = getChatTokens(safeMode);

  return createTheme({
    chat: tokens,
    palette: {
      mode: safeMode,
      primary: {
        main: tokens.accent,
        light: tokens.accentHover,
        dark: tokens.accentDark,
        contrastText: tokens.accentContrast,
      },
      secondary: {
        main: tokens.info,
        contrastText: tokens.accentContrast,
      },
      background: {
        default: tokens.canvas,
        paper: tokens.panel,
      },
      text: {
        primary: tokens.textPrimary,
        secondary: tokens.textSecondary,
      },
      divider: tokens.border,
      success: {
        main: tokens.online,
      },
      warning: {
        main: tokens.warning,
      },
      error: {
        main: tokens.danger,
      },
    },
    shape: {
      borderRadius: 4,
    },
    typography: {
      fontFamily:
        "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif",
      h5: {
        fontWeight: 700,
        letterSpacing: '-0.02em',
      },
      h6: {
        fontWeight: 600,
        letterSpacing: '-0.01em',
      },
      subtitle2: {
        fontWeight: 600,
        letterSpacing: '0.01em',
      },
      button: {
        textTransform: 'none',
        fontWeight: 600,
      },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          ':root': {
            '--rt-canvas': tokens.canvas,
            '--rt-canvas-dot': tokens.canvasDot,
            '--rt-canvas-accent-dot': tokens.canvasAccentDot,
            '--rt-scroll-thumb': tokens.scrollThumb,
            '--rt-scroll-thumb-hover': tokens.scrollThumbHover,
            '--rt-accent': tokens.accent,
          },
          'html, body, #root': {
            backgroundColor: tokens.canvas,
            color: tokens.textPrimary,
          },
        },
      },
      MuiAppBar: {
        styleOverrides: {
          root: {
            backgroundColor: tokens.surface,
            color: tokens.textPrimary,
            backgroundImage: 'none',
            boxShadow: 'none',
            borderRadius: 0,
            borderBottom: `1px solid ${tokens.border}`,
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: tokens.panel,
            color: tokens.textPrimary,
            backgroundImage: 'none',
            borderRadius: 0,
            borderColor: tokens.border,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: tokens.panel,
            backgroundImage: 'none',
            border: `1px solid ${tokens.border}`,
            borderRadius: 4,
            boxShadow: 'none',
          },
        },
      },
      MuiPopover: {
        styleOverrides: {
          paper: {
            backgroundColor: tokens.panel,
            backgroundImage: 'none',
            border: `1px solid ${tokens.border}`,
            borderRadius: 4,
            boxShadow: 'none',
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
            borderRadius: 4,
          },
        },
      },
      MuiAvatar: {
        defaultProps: {
          variant: 'rounded',
        },
        styleOverrides: {
          root: {
            borderRadius: 4,
          },
          rounded: {
            borderRadius: 4,
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 4,
          },
        },
      },
      MuiBadge: {
        styleOverrides: {
          badge: {
            borderRadius: 2,
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 4,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            backgroundColor: tokens.inputBg,
            borderRadius: 4,
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: tokens.inputBorder,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: tokens.inputBorderHover,
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: tokens.accent,
              borderWidth: 1.5,
            },
          },
          input: {
            '&:-webkit-autofill': {
              WebkitBoxShadow: `0 0 0 100px ${tokens.inputBg} inset`,
              WebkitTextFillColor: tokens.textPrimary,
            },
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 4,
            paddingInline: 16,
            boxShadow: 'none',
          },
          containedPrimary: {
            boxShadow: 'none',
            '&:hover': {
              backgroundColor: tokens.accentHover,
              boxShadow: 'none',
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: 4,
          },
        },
      },
      MuiFab: {
        styleOverrides: {
          root: {
            borderRadius: 4,
            boxShadow: 'none',
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 0,
            '&:hover': {
              backgroundColor: tokens.surfaceHover,
            },
            '&.Mui-selected': {
              backgroundColor: tokens.surfaceActive,
              '&:hover': {
                backgroundColor: tokens.surfaceActive,
              },
            },
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: tokens.tooltipBg,
            color: tokens.tooltipText,
            border: `1px solid ${tokens.border}`,
            borderRadius: 4,
            fontSize: '0.75rem',
          },
        },
      },
    },
  });
}

const defaultTheme = createAppTheme('dark');

export default defaultTheme;
