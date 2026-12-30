import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Switch,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import TagRoundedIcon from '@mui/icons-material/TagRounded';
import apiClient, { getApiErrorMessage } from '../api/apiClient';

function CreateRoomDialog({ open, onClose, onRoomCreated }) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [adminsOnlyChat, setAdminsOnlyChat] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setName('');
      setDescription('');
      setIsPrivate(false);
      setAdminsOnlyChat(false);
      setError('');
      setSubmitting(false);
    }
  }, [open]);

  const trimmedName = name.trim();
  const isNameValid = trimmedName.length >= 2 && trimmedName.length <= 40;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!trimmedName) {
      setError('Please enter a group name.');
      return;
    }
    if (trimmedName.length < 2) {
      setError('Group name must be at least 2 characters.');
      return;
    }
    if (trimmedName.length > 40) {
      setError('Group name must be 40 characters or fewer.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiClient.post('/rooms', {
        name: trimmedName,
        description: description.trim(),
        isPrivate,
        adminsOnlyChat,
      });
      const payload = data?.data || data;
      const createdRoom = payload?.room || payload;
      if (onRoomCreated) {
        onRoomCreated(createdRoom);
      }
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not create group. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const toggleRowSx = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
    p: 1.5,
    borderRadius: '4px',
    border: `1px solid ${theme.chat.border}`,
    backgroundColor: theme.chat.surface,
  };

  return (
    <Dialog
      open={open}
      onClose={submitting ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="create-room-dialog-title"
    >
      <form onSubmit={handleSubmit} noValidate>
        <DialogTitle
          id="create-room-dialog-title"
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            pb: 1.25,
            borderBottom: `1px solid ${theme.chat.border}`,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center">
            <TagRoundedIcon sx={{ color: theme.chat.accent }} />
            <Typography variant="h6" component="span">
              Create Group
            </Typography>
          </Stack>
          <IconButton
            onClick={onClose}
            disabled={submitting}
            size="small"
            aria-label="Close dialog"
            sx={{ color: theme.chat.textSecondary }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ pt: '20px !important' }}>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mb: 2.25 }}
          >
            Create a public or private group chat and configure messaging permissions.
          </Typography>

          <Stack spacing={2}>
            {error && (
              <Alert severity="error" variant="outlined">
                {error}
              </Alert>
            )}

            <TextField
              autoFocus
              fullWidth
              required
              label="Group Name"
              placeholder="e.g. design-team, weekend-plans"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              inputProps={{ maxLength: 40 }}
              helperText={`${name.trim().length}/40 characters`}
              disabled={submitting}
            />

            <TextField
              fullWidth
              multiline
              minRows={2}
              maxRows={4}
              label="Description (optional)"
              placeholder="What is this group about?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              inputProps={{ maxLength: 160 }}
              helperText={`${description.trim().length}/160 characters`}
              disabled={submitting}
            />

            <Box sx={toggleRowSx}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  Private Group
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Requires Owner/Admin approval to join
                </Typography>
              </Box>
              <Switch
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                disabled={submitting}
                color="primary"
                inputProps={{ 'aria-label': 'Private group' }}
              />
            </Box>

            <Box sx={toggleRowSx}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  Admins-only chat
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Only Owner and Admins can send messages
                </Typography>
              </Box>
              <Switch
                checked={adminsOnlyChat}
                onChange={(e) => setAdminsOnlyChat(e.target.checked)}
                disabled={submitting}
                color="primary"
                inputProps={{ 'aria-label': 'Admins-only chat' }}
              />
            </Box>
          </Stack>
        </DialogContent>

        <DialogActions
          sx={{
            px: 3,
            py: 2,
            borderTop: `1px solid ${theme.chat.border}`,
          }}
        >
          <Button
            onClick={onClose}
            disabled={submitting}
            color="inherit"
            sx={{ color: theme.chat.textSecondary }}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={submitting || !isNameValid}
            startIcon={
              submitting ? <CircularProgress size={16} color="inherit" /> : null
            }
          >
            {submitting ? 'Creating...' : 'Create Group'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default CreateRoomDialog;
