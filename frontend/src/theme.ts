import { createTheme, responsiveFontSizes } from '@mui/material/styles';

// colorSchemes + useColorScheme give light/dark with the choice persisted in localStorage.
export const theme = responsiveFontSizes(createTheme({
  cssVariables: { colorSchemeSelector: 'class' },
  colorSchemes: {
    light: { palette: { primary: { main: '#4f46e5' }, background: { default: '#f7f7fb' } } },
    dark: { palette: { primary: { main: '#818cf8' }, background: { default: '#0f1117', paper: '#171a23' } } },
  },
  spacing: 8,
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    h1: { fontWeight: 700 },
    h2: { fontWeight: 700 },
    h3: { fontWeight: 700 },
    h4: { fontWeight: 700 },
    h5: { fontWeight: 600 },
    h6: { fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiCard: { defaultProps: { variant: 'outlined' } },
    MuiAppBar: { defaultProps: { elevation: 0, color: 'inherit' } },
  },
}));
