'use client';

import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNotify } from '@/components/feedback/FeedbackProvider';
import { Loading } from '@/components/feedback/Loading';
import { PageHeader } from '@/components/layout/PageHeader';
import { GYM_SETTINGS_QUERY, type GymSettings, type GymSettingsData } from '@/graphql/gym-settings';
import { gqlRequest } from '@/lib/graphql';
import { formatCrPhone, parseCrPhone, whatsappUrl } from '@/lib/whatsapp';

const UPDATE_GYM_SETTINGS = `mutation UpdateGymSettings($set: gym_settings_set_input!) {
  update_gym_settings_by_pk(pk_columns: { id: true }, _set: $set) { whatsapp_phone address }
}`;

export default function GymPage() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['gym-settings'],
    queryFn: () => gqlRequest<GymSettingsData>(GYM_SETTINGS_QUERY),
  });
  const settings = data?.gym_settings[0];

  return (
    <>
      <PageHeader title="Gimnasio" />
      {isPending ? (
        <Loading />
      ) : isError || !settings ? (
        <Typography color="error">No se pudieron cargar los datos del Gimnasio.</Typography>
      ) : (
        <GymSettingsForm key={`${settings.whatsapp_phone}|${settings.address}`} settings={settings} />
      )}
    </>
  );
}

function GymSettingsForm({ settings }: { settings: GymSettings }) {
  const qc = useQueryClient();
  const notify = useNotify();
  const [phone, setPhone] = useState(settings.whatsapp_phone ? formatCrPhone(settings.whatsapp_phone) : '');
  const [address, setAddress] = useState(settings.address ?? '');
  const [touched, setTouched] = useState(false);

  const phoneValue = phone.trim() === '' ? null : parseCrPhone(phone);
  const phoneInvalid = phone.trim() !== '' && phoneValue === null;

  const save = useMutation({
    mutationFn: () =>
      gqlRequest(UPDATE_GYM_SETTINGS, { set: { whatsapp_phone: phoneValue, address: address.trim() || null } }),
    onSuccess: () => {
      notify.success('Datos del Gimnasio guardados');
      qc.invalidateQueries({ queryKey: ['gym-settings'] });
    },
    onError: () => notify.error('No se pudieron guardar los datos del Gimnasio'),
  });

  const submit = () => {
    setTouched(true);
    if (!phoneInvalid) save.mutate();
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, maxWidth: 560 }}>
      <Stack spacing={3}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
          <TextField
            label="WhatsApp del Gimnasio"
            placeholder="8888-7777"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={touched && phoneInvalid}
            helperText={
              touched && phoneInvalid
                ? 'Número de Costa Rica de 8 dígitos'
                : 'Los Clientes lo usan para pedir que se restablezca su acceso. Vacío = no se muestra.'
            }
            slotProps={{ htmlInput: { inputMode: 'tel' } }}
            sx={{ flexGrow: 1 }}
          />
          <Button
            href={phoneValue ? whatsappUrl(phoneValue) : '#'}
            target="_blank"
            rel="noopener noreferrer"
            disabled={!phoneValue}
            startIcon={<OpenInNewIcon />}
            sx={{ mt: 1, flexShrink: 0 }}
          >
            Probar
          </Button>
        </Stack>
        <TextField
          label="Dirección"
          placeholder="Cairo, Siquirres"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          multiline
          minRows={2}
          helperText="Opcional"
        />
        <Button variant="contained" onClick={submit} disabled={save.isPending} sx={{ alignSelf: 'flex-start' }}>
          Guardar
        </Button>
      </Stack>
    </Paper>
  );
}
