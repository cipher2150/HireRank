import UploadFileIcon from '@mui/icons-material/UploadFile';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Link,
  Stack,
  Typography,
} from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type DragEvent } from 'react';
import { api, fieldError } from '../api/client';

export default function ImportDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  const upload = useMutation({
    mutationFn: api.importCandidates,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
      queryClient.invalidateQueries({ queryKey: ['ranking'] });
    },
  });

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    setFile(f);
    upload.reset();
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files[0]);
  };

  const result = upload.data;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Import candidates from CSV</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Columns: name, email, location, years_experience, skills (separated by semicolons), open_to_remote
            (true/false). Rows are matched by email: existing candidates are updated. Max 1 MB / 1000 rows.{' '}
            <Link href="/sample_candidates.csv" download>
              Download sample CSV
            </Link>
          </Typography>
          <Box
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            sx={{
              border: 2,
              borderStyle: 'dashed',
              borderColor: dragging ? 'primary.main' : 'divider',
              bgcolor: dragging ? 'action.hover' : 'transparent',
              borderRadius: 1,
              p: 4,
              textAlign: 'center',
            }}
          >
            <Stack spacing={1.5} sx={{ alignItems: 'center' }}>
              <UploadFileIcon color="action" fontSize="large" aria-hidden />
              <Typography>{file ? file.name : 'Drag and drop a CSV file here, or'}</Typography>
              <Button variant="outlined" component="label">
                {file ? 'Choose another file' : 'Choose file'}
                <input hidden type="file" accept=".csv,text/csv" onChange={(e) => pick(e.target.files?.[0])} />
              </Button>
            </Stack>
          </Box>

          {fieldError(upload.error, 'file') && <Alert severity="error">{fieldError(upload.error, 'file')}</Alert>}

          {result && (
            <Alert severity={result.errors.length ? 'warning' : 'success'}>
              Created {result.created}, updated {result.updated}
              {result.errors.length > 0 && `, ${result.errors.length} row(s) skipped`}.
              {result.errors.length > 0 && (
                <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5, maxHeight: 200, overflow: 'auto' }}>
                  {result.errors.map(({ row, errors }) => (
                    <li key={row}>
                      Row {row}:{' '}
                      {Object.entries(errors)
                        .map(([field, msgs]) => `${field}: ${msgs.join(' ')}`)
                        .join('; ')}
                    </li>
                  ))}
                </Box>
              )}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>{result ? 'Done' : 'Cancel'}</Button>
        <Button
          variant="contained"
          disabled={!file || Boolean(result)}
          loading={upload.isPending}
          onClick={() => file && upload.mutate(file)}
        >
          Import
        </Button>
      </DialogActions>
    </Dialog>
  );
}
