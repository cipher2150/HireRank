import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import MenuIcon from '@mui/icons-material/Menu';
import QueryStatsIcon from '@mui/icons-material/QueryStats';
import {
  AppBar,
  Box,
  Button,
  Container,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import { useColorScheme } from '@mui/material/styles';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { getToken } from '../api/client';

const NAV = [
  { to: '/jobs', label: 'Jobs' },
  { to: '/candidates', label: 'Candidates' },
];

function ThemeToggle() {
  const { mode, systemMode, setMode } = useColorScheme();
  const dark = (mode === 'system' ? systemMode : mode) === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <Tooltip title={label}>
      <IconButton onClick={() => setMode(dark ? 'light' : 'dark')} aria-label={label} color="inherit">
        {dark ? <LightModeIcon /> : <DarkModeIcon />}
      </IconButton>
    </Tooltip>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const authed = Boolean(getToken());

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar position="sticky" sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Container maxWidth="lg">
          <Toolbar disableGutters sx={{ gap: 1 }}>
            {authed && (
              <IconButton
                aria-label="Open navigation"
                onClick={() => setOpen(true)}
                sx={{ display: { md: 'none' } }}
                color="inherit"
              >
                <MenuIcon />
              </IconButton>
            )}
            <Stack
              direction="row"
              spacing={1}
              component={Link}
              to={authed ? '/jobs' : '/'}
              sx={{ alignItems: 'center', color: 'inherit', textDecoration: 'none', mr: 3 }}
            >
              <QueryStatsIcon color="primary" />
              <Typography variant="h6" component="span">
                HireRank
              </Typography>
            </Stack>
            {authed && (
              <Stack component="nav" aria-label="Main" direction="row" spacing={1} sx={{ display: { xs: 'none', md: 'flex' } }}>
                {NAV.map((n) => (
                  <Button
                    key={n.to}
                    component={NavLink}
                    to={n.to}
                    color="inherit"
                    sx={{ '&.active': { color: 'primary.main', bgcolor: 'action.selected' } }}
                  >
                    {n.label}
                  </Button>
                ))}
              </Stack>
            )}
            <Box sx={{ flexGrow: 1 }} />
            <ThemeToggle />
          </Toolbar>
        </Container>
      </AppBar>

      <Drawer open={open} onClose={() => setOpen(false)}>
        <Box sx={{ width: 240 }} role="presentation">
          <Typography variant="h6" sx={{ p: 2 }}>
            HireRank
          </Typography>
          <Divider />
          <List component="nav" aria-label="Main">
            {NAV.map((n) => (
              <ListItemButton key={n.to} component={NavLink} to={n.to} onClick={() => setOpen(false)}>
                <ListItemText primary={n.label} />
              </ListItemButton>
            ))}
          </List>
        </Box>
      </Drawer>

      <Container maxWidth="lg" component="main" sx={{ py: { xs: 3, md: 4 } }}>
        <Outlet />
      </Container>
    </Box>
  );
}
