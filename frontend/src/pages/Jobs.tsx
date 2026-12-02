import AddIcon from '@mui/icons-material/Add';
import PlaceIcon from '@mui/icons-material/Place';
import { Box, Button, Card, CardActions, CardContent, Chip, Skeleton, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../api/client';
import EmptyState from '../components/EmptyState';

const GRID = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' } };

export default function Jobs() {
  const { data: jobs, isPending } = useQuery({ queryKey: ['jobs'], queryFn: api.jobs });

  return (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="h4" component="h1">
          Jobs
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} component={Link} to="/jobs/new">
          New job
        </Button>
      </Stack>

      {isPending ? (
        <Box sx={GRID}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={170} />
          ))}
        </Box>
      ) : !jobs?.length ? (
        <EmptyState
          title="No jobs yet"
          text="Create a job with weighted skill requirements to start ranking candidates."
          action={
            <Button variant="contained" component={Link} to="/jobs/new">
              Create a job
            </Button>
          }
        />
      ) : (
        <Box sx={GRID}>
          {jobs.map((job) => (
            <Card key={job.id} sx={{ display: 'flex', flexDirection: 'column' }}>
              <CardContent sx={{ flexGrow: 1 }}>
                <Typography variant="h6" component="h2" gutterBottom>
                  {job.title}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'text.secondary', mb: 1.5 }}>
                  <PlaceIcon fontSize="small" aria-hidden />
                  <Typography variant="body2">{job.location || 'No location'}</Typography>
                  {job.remote_ok && <Chip size="small" label="Remote OK" />}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {job.requirements.length} requirement{job.requirements.length === 1 ? '' : 's'} ·{' '}
                  {job.requirements.filter((r) => r.must_have).length} must-have
                </Typography>
              </CardContent>
              <CardActions sx={{ px: 2, pb: 2 }}>
                <Button variant="contained" component={Link} to={`/jobs/${job.id}`}>
                  View ranking
                </Button>
                <Button component={Link} to={`/jobs/${job.id}/edit`} aria-label={`Edit ${job.title}`}>
                  Edit
                </Button>
              </CardActions>
            </Card>
          ))}
        </Box>
      )}
    </Stack>
  );
}
