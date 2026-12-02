import {
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
} from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, fieldError, type Candidate, type CandidateInput } from '../api/client';
import { useSkillOptions } from '../api/hooks';

/** Add (candidate undefined) or edit a candidate. Mount it fresh for each open so state starts clean. */
export default function CandidateDialog({ candidate, onClose }: { candidate?: Candidate; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CandidateInput>({
    name: candidate?.name ?? '',
    email: candidate?.email ?? '',
    location: candidate?.location ?? '',
    years_experience: candidate?.years_experience ?? 0,
    open_to_remote: candidate?.open_to_remote ?? false,
    skills: candidate?.skills ?? [],
  });
  const [skillInput, setSkillInput] = useState('');
  const options = useSkillOptions(skillInput);

  const save = useMutation({
    mutationFn: (data: CandidateInput) =>
      candidate ? api.updateCandidate(candidate.id, data) : api.createCandidate(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
      queryClient.invalidateQueries({ queryKey: ['ranking'] });
      onClose();
    },
  });

  const set = <K extends keyof CandidateInput>(key: K, value: CandidateInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const err = (field: string) => fieldError(save.error, field);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Keep a typed-but-not-entered skill instead of silently dropping it.
    const pending = skillInput.trim();
    save.mutate({ ...form, skills: pending ? [...form.skills, pending] : form.skills });
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit} noValidate>
      <DialogTitle>{candidate ? 'Edit candidate' : 'Add candidate'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label="Name" required autoFocus value={form.name} onChange={(e) => set('name', e.target.value)}
            error={Boolean(err('name'))} helperText={err('name')} />
          <TextField label="Email" type="email" required value={form.email} onChange={(e) => set('email', e.target.value)}
            error={Boolean(err('email'))} helperText={err('email')} />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField label="Location (city)" value={form.location} onChange={(e) => set('location', e.target.value)}
              error={Boolean(err('location'))} helperText={err('location')} sx={{ flex: 1 }} />
            <TextField
              label="Years of experience"
              type="number"
              value={form.years_experience}
              onChange={(e) => set('years_experience', Number(e.target.value))}
              slotProps={{ htmlInput: { min: 0, max: 50, step: 0.5 } }}
              error={Boolean(err('years_experience'))}
              helperText={err('years_experience')}
              sx={{ width: { sm: 200 } }}
            />
          </Stack>
          <FormControlLabel
            control={<Switch checked={form.open_to_remote} onChange={(e) => set('open_to_remote', e.target.checked)} />}
            label="Open to remote"
          />
          <Autocomplete
            multiple
            freeSolo
            options={options}
            value={form.skills}
            onChange={(_, value) => set('skills', value)}
            inputValue={skillInput}
            onInputChange={(_, value) => setSkillInput(value)}
            filterOptions={(x) => x.filter((o) => !form.skills.includes(o))}
            renderInput={(params) => (
              <TextField {...params} label="Skills" error={Boolean(err('skills'))}
                helperText={err('skills') ?? 'Type a skill and press Enter. Aliases like "JS" or "k8s" are normalized.'} />
            )}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" loading={save.isPending}>
          {candidate ? 'Save' : 'Add candidate'}
        </Button>
      </DialogActions>
      </form>
    </Dialog>
  );
}
