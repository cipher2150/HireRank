import BoltIcon from '@mui/icons-material/Bolt';
import InsightsIcon from '@mui/icons-material/Insights';
import TuneIcon from '@mui/icons-material/Tune';
import { Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api, setToken } from '../api/client';

const FEATURES = [
  { icon: <TuneIcon color="primary" />, title: 'Weighted requirements', text: 'Rate each skill 1–5 and mark must-haves.' },
  { icon: <InsightsIcon color="primary" />, title: 'Explained scores', text: 'Every score breaks down into skills, experience and location.' },
  { icon: <BoltIcon color="primary" />, title: 'Live re-ranking', text: 'Move the weight sliders and the shortlist re-orders instantly.' },
];

export default function Landing() {
  const navigate = useNavigate();
  const guest = useMutation({
    mutationFn: api.guest,
    onSuccess: ({ token }) => {
      setToken(token);
      navigate('/jobs');
    },
  });

  return (
    <Stack spacing={6} sx={{ py: { xs: 4, md: 10 }, alignItems: 'center', textAlign: 'center' }}>
      <Stack spacing={2} sx={{ maxWidth: 720, alignItems: 'center' }}>
        <Typography variant="h3" component="h1">
          Rank candidates against any job, and see exactly why.
        </Typography>
        <Typography variant="h6" component="p" color="text.secondary" sx={{ fontWeight: 400 }}>
          HireRank scores every candidate on skills, experience and location, with a transparent breakdown.
        </Typography>
        <Box sx={{ pt: 2 }}>
          <Button size="large" variant="contained" onClick={() => guest.mutate()} loading={guest.isPending}>
            Try the live demo
          </Button>
        </Box>
      </Stack>
      <Box
        component="ul"
        sx={{
          listStyle: 'none',
          p: 0,
          m: 0,
          width: '100%',
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
        }}
      >
        {FEATURES.map((f) => (
          <Card component="li" key={f.title}>
            <CardContent>
              <Stack spacing={1} sx={{ alignItems: 'center' }}>
                {f.icon}
                <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>
                  {f.title}
                </Typography>
                <Typography color="text.secondary">{f.text}</Typography>
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Stack>
  );
}
