import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  FormControlLabel,
  IconButton,
  Paper,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, ApiError, fieldError, type Job, type JobInput, type Requirement } from '../api/client';
import { useSkillOptions } from '../api/hooks';
import EmptyState from '../components/EmptyState';

type Row = Requirement & { key: number };
type RowErrors = Partial<Record<keyof Requirement, string[]>>;

let nextKey = 0;
const toRow = (r: Requirement): Row => ({ ...r, key: nextKey++ });
const blankRow = () => toRow({ skill: '', weight: 3, must_have: false });

function RequirementRow({
  row,
  index,
  errors,
  onChange,
  onRemove,
}: {
  row: Row;
  index: number;
  errors?: RowErrors;
  onChange: (patch: Partial<Requirement>) => void;
  onRemove?: () => void;
}) {
  const options = useSkillOptions(row.skill);
  const n = index + 1;
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'flex-start' } }}>
      <Autocomplete
        freeSolo
        options={options}
        inputValue={row.skill}
        onInputChange={(_, value) => onChange({ skill: value })}
        filterOptions={(x) => x}
        sx={{ flex: 1 }}
        renderInput={(params) => (
          <TextField
            {...params}
            label={`Skill ${n}`}
            required
            error={Boolean(errors?.skill)}
            helperText={errors?.skill?.[0]}
          />
        )}
      />
      <TextField
        label={`Weight ${n}`}
        type="number"
        value={row.weight}
        onChange={(e) => onChange({ weight: Number(e.target.value) })}
        slotProps={{ htmlInput: { min: 1, max: 5 } }}
        error={Boolean(errors?.weight)}
        helperText={errors?.weight?.[0] ?? '1 (nice) – 5 (critical)'}
        sx={{ width: { sm: 150 } }}
      />
      <Stack direction="row" sx={{ alignItems: 'center', minHeight: 56 }}>
        <FormControlLabel
          control={<Switch checked={row.must_have} onChange={(e) => onChange({ must_have: e.target.checked })} />}
          label="Must-have"
        />
        <Tooltip title="Remove requirement">
          <span>
            <IconButton aria-label={`Remove requirement ${n}`} onClick={onRemove} disabled={!onRemove}>
              <DeleteOutlineIcon />
            </IconButton>
          </span>
        </Tooltip>
      </Stack>
    </Stack>
  );
}

function Form({ job }: { job?: Job }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(job?.title ?? '');
  const [location, setLocation] = useState(job?.location ?? '');
  const [remoteOk, setRemoteOk] = useState(job?.remote_ok ?? false);
  const [minYears, setMinYears] = useState(String(job?.min_years ?? 0));
  const [idealYears, setIdealYears] = useState(String(job?.ideal_years ?? 3));
  const [rows, setRows] = useState<Row[]>(() => (job?.requirements.length ? job.requirements.map(toRow) : [blankRow()]));

  const save = useMutation({
    mutationFn: (data: JobInput | Partial<JobInput>) =>
      job ? api.updateJob(job.id, data) : api.createJob(data as JobInput),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['job', saved.id] });
      queryClient.invalidateQueries({ queryKey: ['ranking', saved.id] });
      navigate(`/jobs/${saved.id}`);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({
      title,
      location,
      remote_ok: remoteOk,
      min_years: Number(minYears),
      ideal_years: Number(idealYears),
      requirements: rows.map(({ skill, weight, must_have }) => ({ skill, weight, must_have })),
    });
  };

  const err = save.error;
  const reqErrors = err instanceof ApiError ? err.data.requirements : undefined;
  const rowErrors = Array.isArray(reqErrors) && typeof reqErrors[0] === 'object' ? (reqErrors as RowErrors[]) : [];
  const listError = fieldError(err, 'requirements');
  const formError = fieldError(err, 'non_field_errors') ?? fieldError(err, 'weight_skills');

  const update = (key: number, patch: Partial<Requirement>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <Stack spacing={3}>
        <Typography variant="h4" component="h1">
          {job ? 'Edit job' : 'New job'}
        </Typography>
        {formError && <Alert severity="error">{formError}</Alert>}

        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
          <Stack spacing={2}>
            <Typography variant="h6" component="h2">
              Details
            </Typography>
            <TextField
              label="Title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              error={Boolean(fieldError(err, 'title'))}
              helperText={fieldError(err, 'title')}
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Location (city)"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                error={Boolean(fieldError(err, 'location'))}
                helperText={fieldError(err, 'location')}
                sx={{ flex: 1 }}
              />
              <FormControlLabel
                control={<Switch checked={remoteOk} onChange={(e) => setRemoteOk(e.target.checked)} />}
                label="Remote OK"
              />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Minimum years"
                type="number"
                value={minYears}
                onChange={(e) => setMinYears(e.target.value)}
                slotProps={{ htmlInput: { min: 0, max: 50, step: 0.5 } }}
                error={Boolean(fieldError(err, 'min_years'))}
                helperText={fieldError(err, 'min_years')}
                sx={{ flex: 1 }}
              />
              <TextField
                label="Ideal years"
                type="number"
                value={idealYears}
                onChange={(e) => setIdealYears(e.target.value)}
                slotProps={{ htmlInput: { min: 0, max: 50, step: 0.5 } }}
                error={Boolean(fieldError(err, 'ideal_years'))}
                helperText={fieldError(err, 'ideal_years') ?? 'Full experience points at or above this.'}
                sx={{ flex: 1 }}
              />
            </Stack>
          </Stack>
        </Paper>

        <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
          <Stack spacing={2}>
            <Typography variant="h6" component="h2">
              Requirements
            </Typography>
            {listError && <Alert severity="error">{listError}</Alert>}
            {rows.map((row, i) => (
              <RequirementRow
                key={row.key}
                row={row}
                index={i}
                errors={rowErrors[i]}
                onChange={(patch) => update(row.key, patch)}
                onRemove={rows.length > 1 ? () => setRows((rs) => rs.filter((r) => r.key !== row.key)) : undefined}
              />
            ))}
            <Box>
              <Button startIcon={<AddIcon />} onClick={() => setRows((rs) => [...rs, blankRow()])}>
                Add requirement
              </Button>
            </Box>
          </Stack>
        </Paper>

        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          <Button component={Link} to={job ? `/jobs/${job.id}` : '/jobs'}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" loading={save.isPending}>
            {job ? 'Save changes' : 'Create job'}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

export default function JobForm() {
  const { id } = useParams();
  const jobId = Number(id);
  const { data: job, isPending } = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => api.job(jobId),
    enabled: Boolean(id),
  });

  if (id && isPending) return <Skeleton variant="rounded" height={480} />;
  if (id && !job) {
    return (
      <EmptyState
        title="Job not found"
        text="It may have been deleted."
        action={<Button component={Link} to="/jobs">Back to jobs</Button>}
      />
    );
  }
  return <Form key={job?.id ?? 'new'} job={job} />;
}
