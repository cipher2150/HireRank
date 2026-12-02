import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import EditIcon from '@mui/icons-material/Edit';
import SearchIcon from '@mui/icons-material/Search';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  DataGrid,
  GridActionsCellItem,
  type GridColDef,
  type GridPaginationModel,
  type GridSortModel,
} from '@mui/x-data-grid';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type Candidate } from '../api/client';
import { useDebounced } from '../api/hooks';
import CandidateDialog from '../components/CandidateDialog';
import EmptyState from '../components/EmptyState';
import ImportDialog from '../components/ImportDialog';

const PAGE_SIZE = 25;

type DialogState = { kind: 'add' } | { kind: 'edit'; candidate: Candidate } | { kind: 'import' } | null;

export default function Candidates() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [pagination, setPagination] = useState<GridPaginationModel>({ page: 0, pageSize: PAGE_SIZE });
  const [sort, setSort] = useState<GridSortModel>([]);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toDelete, setToDelete] = useState<Candidate | null>(null);
  const debouncedSearch = useDebounced(search.trim(), 300);
  const ordering = sort[0] ? `${sort[0].sort === 'desc' ? '-' : ''}${sort[0].field}` : 'name';

  const params = { page: pagination.page + 1, search: debouncedSearch, ordering };
  const { data, isPending, isFetching } = useQuery({
    queryKey: ['candidates', params],
    queryFn: () => api.candidates(params),
    placeholderData: keepPreviousData,
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.deleteCandidate(id),
    onSuccess: () => {
      setToDelete(null);
      queryClient.invalidateQueries({ queryKey: ['candidates'] });
      queryClient.invalidateQueries({ queryKey: ['ranking'] });
    },
  });

  const columns: GridColDef<Candidate>[] = [
    { field: 'name', headerName: 'Name', flex: 1, minWidth: 150 },
    { field: 'email', headerName: 'Email', flex: 1, minWidth: 200 },
    { field: 'location', headerName: 'Location', width: 130 },
    { field: 'years_experience', headerName: 'Years', type: 'number', width: 90 },
    {
      field: 'open_to_remote',
      headerName: 'Remote',
      width: 90,
      valueGetter: (value: boolean) => (value ? 'Yes' : 'No'),
    },
    {
      field: 'skills',
      headerName: 'Skills',
      flex: 1.5,
      minWidth: 200,
      sortable: false,
      valueGetter: (value: string[]) => value.join(', '),
    },
    {
      field: 'actions',
      type: 'actions',
      headerName: 'Actions',
      width: 100,
      getActions: ({ row }) => [
        <GridActionsCellItem
          key="edit"
          icon={<EditIcon />}
          label={`Edit ${row.name}`}
          onClick={() => setDialog({ kind: 'edit', candidate: row })}
        />,
        <GridActionsCellItem
          key="delete"
          icon={<DeleteOutlineIcon />}
          label={`Delete ${row.name}`}
          onClick={() => setToDelete(row)}
        />,
      ],
    },
  ];

  const empty = !isPending && data?.count === 0 && !debouncedSearch;

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ justifyContent: 'space-between' }}>
        <Typography variant="h4" component="h1">
          Candidates
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button startIcon={<UploadFileIcon />} variant="outlined" onClick={() => setDialog({ kind: 'import' })}>
            Import CSV
          </Button>
          <Button startIcon={<AddIcon />} variant="contained" onClick={() => setDialog({ kind: 'add' })}>
            Add candidate
          </Button>
        </Stack>
      </Stack>

      {empty ? (
        <EmptyState
          title="No candidates yet"
          text="Add candidates one by one or import a CSV file."
          action={
            <>
              <Button variant="outlined" onClick={() => setDialog({ kind: 'import' })}>
                Import CSV
              </Button>
              <Button variant="contained" onClick={() => setDialog({ kind: 'add' })}>
                Add candidate
              </Button>
            </>
          }
        />
      ) : (
        <>
          <TextField
            label="Search candidates"
            placeholder="Name, email or skill"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPagination((p) => ({ ...p, page: 0 }));
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon aria-hidden />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ maxWidth: { sm: 400 } }}
          />
          <Box sx={{ width: '100%' }}>
            <DataGrid
              rows={data?.results ?? []}
              columns={columns}
              rowCount={data?.count ?? 0}
              loading={isPending || isFetching}
              paginationMode="server"
              sortingMode="server"
              paginationModel={pagination}
              onPaginationModelChange={setPagination}
              pageSizeOptions={[PAGE_SIZE]}
              sortModel={sort}
              onSortModelChange={(model) => {
                setSort(model);
                setPagination((p) => ({ ...p, page: 0 }));
              }}
              disableColumnMenu
              disableRowSelectionOnClick
              autoHeight
              slotProps={{ loadingOverlay: { variant: 'skeleton', noRowsVariant: 'skeleton' } }}
              sx={{ bgcolor: 'background.paper' }}
              aria-label="Candidates"
            />
          </Box>
        </>
      )}

      {dialog?.kind === 'add' && <CandidateDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'edit' && <CandidateDialog candidate={dialog.candidate} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'import' && <ImportDialog onClose={() => setDialog(null)} />}

      <Dialog open={toDelete !== null} onClose={() => setToDelete(null)}>
        <DialogTitle>Delete candidate?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {toDelete?.name} will be removed from every ranking. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button color="error" variant="contained" loading={remove.isPending} onClick={() => toDelete && remove.mutate(toDelete.id)}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
