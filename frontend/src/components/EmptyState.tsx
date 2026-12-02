import { Paper, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';

export default function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, md: 6 }, textAlign: 'center' }}>
      <Stack spacing={1.5} sx={{ alignItems: 'center' }}>
        <Typography variant="h6">{title}</Typography>
        <Typography color="text.secondary">{text}</Typography>
        {action && <Stack direction="row" spacing={1} sx={{ pt: 1 }}>{action}</Stack>}
      </Stack>
    </Paper>
  );
}
