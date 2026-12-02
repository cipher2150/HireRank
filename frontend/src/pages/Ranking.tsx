import CloseIcon from '@mui/icons-material/Close';
import EditIcon from '@mui/icons-material/Edit';
import PlaceIcon from '@mui/icons-material/Place';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Divider,
  Drawer,
  IconButton,
  LinearProgress,
  Paper,
  Skeleton,
  Slider,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, type ComponentScore, type Job, type RankResult, type Weights } from '../api/client';
import { useDebounced } from '../api/hooks';
import EmptyState from '../components/EmptyState';

type Row = RankResult & { rank: number };

const COMPONENTS: { key: keyof Weights; label: string }[] = [
  { key: 'skills', label: 'Skills' },
  { key: 'experience', label: 'Experience' },
  { key: 'location', label: 'Location' },
];

const savedWeights = (job: Job): Weights => ({
  skills: job.weight_skills,
  experience: job.weight_experience,
  location: job.weight_location,
});

const pts = (c: ComponentScore) => `${c.points}/${c.max_points}`;

function TotalBar({ row }: { row: RankResult }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', width: '100%', height: '100%' }}>
      <Typography variant="body2" sx={{ width: 40, fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
        {row.total.toFixed(1)}
      </Typography>
      <LinearProgress
        variant="determinate"
        value={row.total}
        color={row.disqualified ? 'error' : 'primary'}
        sx={{ flex: 1, height: 8, borderRadius: 4 }}
        aria-label={`Score ${row.total} of 100`}
      />
    </Stack>
  );
}

function Status({ row }: { row: RankResult }) {
  if (!row.disqualified) return <Chip size="small" color="success" variant="outlined" label="Qualified" />;
  const missing = row.reasons.filter((r) => r.startsWith('Missing must-have'));
  return (
    <Tooltip title={missing.join(' · ')}>
      <Chip size="small" color="error" label="Disqualified" tabIndex={0} />
    </Tooltip>
  );
}

function Breakdown({ row, onClose }: { row: Row; onClose: () => void }) {
  return (
    <Box sx={{ width: { xs: '100vw', sm: 420 }, p: 3 }} role="region" aria-label={`Score breakdown for ${row.name}`}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Box>
          <Typography variant="overline" color="text.secondary">
            Rank #{row.rank}
          </Typography>
          <Typography variant="h5" component="h2">
            {row.name}
          </Typography>
        </Box>
        <IconButton onClick={onClose} aria-label="Close breakdown">
          <CloseIcon />
        </IconButton>
      </Stack>
      <Stack spacing={2.5} sx={{ mt: 2 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <Typography variant="h3" component="p" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {row.total.toFixed(1)}
          </Typography>
          <Status row={row} />
        </Stack>
        <Divider />
        {COMPONENTS.map(({ key, label }) => {
          const c = row.components[key];
          return (
            <Box key={key}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {label}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {pts(c)} pts · {Math.round(c.score * 100)}%
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={c.max_points ? (c.points / c.max_points) * 100 : 0}
                sx={{ height: 6, borderRadius: 3 }}
                aria-label={`${label} ${c.points} of ${c.max_points} points`}
              />
            </Box>
          );
        })}
        <Divider />
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Matched skills
          </Typography>
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
            {row.matched_skills.length ? (
              row.matched_skills.map((s) => <Chip key={s} size="small" color="success" label={s} />)
            ) : (
              <Typography variant="body2" color="text.secondary">None</Typography>
            )}
          </Stack>
        </Box>
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Missing skills
          </Typography>
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }}>
            {row.missing_skills.length ? (
              row.missing_skills.map((s) => <Chip key={s} size="small" variant="outlined" label={s} />)
            ) : (
              <Typography variant="body2" color="text.secondary">None</Typography>
            )}
          </Stack>
        </Box>
        <Box>
          <Typography variant="subtitle2" gutterBottom>
            Reasons
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {row.reasons.map((r) => (
              <Typography component="li" variant="body2" key={r} color={r.startsWith('Missing') ? 'error' : undefined}>
                {r}
              </Typography>
            ))}
          </Box>
        </Box>
      </Stack>
    </Box>
  );
}

const columns: GridColDef<Row>[] = [
  { field: 'rank', headerName: '#', width: 60, sortable: false },
  { field: 'name', headerName: 'Name', flex: 1, minWidth: 150 },
  { field: 'total', headerName: 'Score', width: 170, renderCell: ({ row }) => <TotalBar row={row} /> },
  ...COMPONENTS.map(
    ({ key, label }): GridColDef<Row> => ({
      field: key,
      headerName: label,
      width: 115,
      sortable: false,
      valueGetter: (_, row) => row.components[key].points,
      renderCell: ({ row }) => <Chip size="small" variant="outlined" label={pts(row.components[key])} />,
    }),
  ),
  {
    field: 'matched_skills',
    headerName: 'Matched skills',
    flex: 1,
    minWidth: 180,
    sortable: false,
    valueGetter: (_, row) => row.matched_skills.join(', '),
  },
  {
    field: 'disqualified',
    headerName: 'Status',
    width: 130,
    renderCell: ({ row }) => <Status row={row} />,
  },
];

function RankingView({ job }: { job: Job }) {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('md'));
  const queryClient = useQueryClient();
  const [weights, setWeights] = useState<Weights>(savedWeights(job));
  const [selected, setSelected] = useState<Row | null>(null);
  const debounced = useDebounced(weights, 300);
  const valid = debounced.skills + debounced.experience + debounced.location > 0;

  const ranking = useQuery({
    queryKey: ['ranking', job.id, debounced],
    queryFn: () => api.ranking(job.id, debounced),
    placeholderData: keepPreviousData,
    enabled: valid,
  });

  const saveDefault = useMutation({
    mutationFn: () =>
      api.updateJob(job.id, {
        weight_skills: weights.skills,
        weight_experience: weights.experience,
        weight_location: weights.location,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['job', job.id], saved);
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });

  const rows = useMemo<Row[]>(
    () => (ranking.data?.results ?? []).map((r, i) => ({ ...r, rank: i + 1 })),
    [ranking.data],
  );
  const saved = savedWeights(job);
  const dirty = COMPONENTS.some(({ key }) => weights[key] !== saved[key]);
  const meta = ranking.data?.meta;

  return (
    <Stack spacing={3}>
      <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: 'space-between' }}>
          <Box>
            <Typography variant="h4" component="h1">
              {job.title}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'text.secondary', mt: 1 }}>
              <PlaceIcon fontSize="small" aria-hidden />
              <Typography variant="body2">
                {job.location || 'No location'} · {job.min_years}–{job.ideal_years} yrs
              </Typography>
              {job.remote_ok && <Chip size="small" label="Remote OK" />}
            </Stack>
            <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', mt: 1.5 }}>
              {job.requirements.map((r) => (
                <Chip
                  key={r.skill}
                  size="small"
                  label={`${r.skill} ×${r.weight}`}
                  color={r.must_have ? 'primary' : 'default'}
                  variant={r.must_have ? 'filled' : 'outlined'}
                  title={r.must_have ? 'Must-have' : undefined}
                />
              ))}
            </Stack>
          </Box>
          <Box>
            <Button startIcon={<EditIcon />} component={Link} to={`/jobs/${job.id}/edit`}>
              Edit job
            </Button>
          </Box>
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
        <Stack spacing={2}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
            <Typography variant="h6" component="h2">
              Weights
            </Typography>
            {meta && (
              <Chip
                size="small"
                variant="outlined"
                color={meta.cache === 'hit' ? 'success' : 'default'}
                label={`cache ${meta.cache.toUpperCase()} · ${Math.round(meta.ms)} ms · ${meta.count} candidates`}
              />
            )}
          </Stack>
          <Box sx={{ display: 'grid', gap: { xs: 1, md: 4 }, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' } }}>
            {COMPONENTS.map(({ key, label }) => (
              <Box key={key}>
                <Typography id={`w-${key}`} variant="body2" gutterBottom>
                  {label}: <strong>{weights[key]}</strong>
                </Typography>
                <Slider
                  aria-labelledby={`w-${key}`}
                  value={weights[key]}
                  min={0}
                  max={10}
                  step={1}
                  marks
                  valueLabelDisplay="auto"
                  onChange={(_, v) => setWeights((w) => ({ ...w, [key]: v as number }))}
                />
              </Box>
            ))}
          </Box>
          {!valid && <Alert severity="warning">At least one weight must be above zero.</Alert>}
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setWeights(saved)} disabled={!dirty}>
              Reset
            </Button>
            <Button
              variant="outlined"
              onClick={() => saveDefault.mutate()}
              disabled={!dirty || !valid}
              loading={saveDefault.isPending}
            >
              Save as default
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Box sx={{ position: 'relative' }}>
        <LinearProgress
          aria-label="Updating ranking"
          sx={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1, visibility: ranking.isFetching ? 'visible' : 'hidden' }}
        />
        {ranking.isPending && valid ? (
          <Stack spacing={1}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} variant="rounded" height={52} />
            ))}
          </Stack>
        ) : rows.length === 0 ? (
          <EmptyState
            title="No candidates to rank"
            text="Add candidates or import a CSV to see them ranked against this job."
            action={
              <Button variant="contained" component={Link} to="/candidates">
                Go to candidates
              </Button>
            }
          />
        ) : mobile ? (
          <Stack spacing={1.5}>
            {rows.map((row) => (
              <Card key={row.id}>
                <CardActionArea onClick={() => setSelected(row)}>
                  <CardContent>
                    <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', mb: 1 }}>
                      <Typography sx={{ fontWeight: 600 }}>
                        #{row.rank} {row.name}
                      </Typography>
                      <Status row={row} />
                    </Stack>
                    <TotalBar row={row} />
                    <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', mt: 1 }}>
                      {COMPONENTS.map(({ key, label }) => (
                        <Chip key={key} size="small" variant="outlined" label={`${label} ${pts(row.components[key])}`} />
                      ))}
                    </Stack>
                  </CardContent>
                </CardActionArea>
              </Card>
            ))}
          </Stack>
        ) : (
          <DataGrid
            rows={rows}
            columns={columns}
            autoHeight
            disableColumnMenu
            hideFooter={rows.length <= 100}
            initialState={{ pagination: { paginationModel: { pageSize: 100 } } }}
            pageSizeOptions={[100]}
            onRowClick={({ row }) => setSelected(row)}
            onCellKeyDown={({ row }, e) => {
              if (e.key === 'Enter') setSelected(row);
            }}
            getRowClassName={({ row }) => (row.disqualified ? 'disqualified' : '')}
            sx={{
              bgcolor: 'background.paper',
              '& .MuiDataGrid-row': { cursor: 'pointer' },
              '& .disqualified': { color: 'text.secondary' },
            }}
            aria-label="Candidate ranking"
          />
        )}
      </Box>

      <Drawer anchor="right" open={selected !== null} onClose={() => setSelected(null)}>
        {selected && <Breakdown row={selected} onClose={() => setSelected(null)} />}
      </Drawer>
    </Stack>
  );
}

export default function RankingPage() {
  const jobId = Number(useParams().id);
  const { data: job, isPending } = useQuery({ queryKey: ['job', jobId], queryFn: () => api.job(jobId) });

  if (isPending) return <Skeleton variant="rounded" height={320} />;
  if (!job) {
    return (
      <EmptyState
        title="Job not found"
        text="It may have been deleted."
        action={<Button component={Link} to="/jobs">Back to jobs</Button>}
      />
    );
  }
  return <RankingView key={job.id} job={job} />;
}
