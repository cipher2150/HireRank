import { Alert, Snackbar } from '@mui/material';
import { useEffect, useState } from 'react';
import { errorBus as bus } from './notify';

export function Notifier() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const onError = (e: Event) => setMessage((e as CustomEvent<string>).detail);
    bus.addEventListener('error', onError);
    return () => bus.removeEventListener('error', onError);
  }, []);

  return (
    <Snackbar
      open={message !== null}
      autoHideDuration={5000}
      onClose={() => setMessage(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
    >
      <Alert severity="error" variant="filled" onClose={() => setMessage(null)} sx={{ width: '100%' }}>
        {message}
      </Alert>
    </Snackbar>
  );
}
