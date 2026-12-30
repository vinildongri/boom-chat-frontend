import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ExploreOutlinedIcon from '@mui/icons-material/ExploreOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TagRoundedIcon from '@mui/icons-material/TagRounded';
import apiClient, { getApiErrorMessage } from '../api/apiClient';

function DiscoverGroupsDialog({
  open,
  refreshToken = 0,
  onClose,
  onOpenGroup,
  onGroupJoined,
  onFeedback,
}) {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyRoomId, setBusyRoomId] = useState(null);

  const fetchGroups = useCallback(async (query = '') => {
    setLoading(true);
    setError('');
    try {
      const encoded = encodeURIComponent(query.trim());
      const data = await apiClient.get(`/rooms/discover?search=${encoded}`);
      const payload = data?.data || data;
      const list = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.rooms)
        ? payload.rooms
        : [];
      setGroups(list);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load groups.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => {
      fetchGroups(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [open, search, refreshToken, fetchGroups]);

  const handleJoin = async (group) => {
    const roomId = String(group._id || group.id || '');
    if (!roomId) return;

    setBusyRoomId(roomId);
    setError('');
    try {
      const data = await apiClient.post(`/rooms/${encodeURIComponent(roomId)}/join`);
      const payload = data?.data || data;
      const status = payload?.status || (group.isPrivate ? 'pending' : 'joined');
      const updatedRoom = payload?.room || group;

      if (status === 'joined') {
        setGroups((prev) =>
          prev.map((item) =>
            String(item._id || item.id) === roomId
              ? { ...item, ...updatedRoom, isMember: true, hasPendingRequest: false }
              : item
          )
        );
        if (onGroupJoined) {
          onGroupJoined(updatedRoom);
        }
        if (onFeedback) {
          onFeedback(`Joined "${group.name}".`, 'success');
        }
        onClose();
      } else {
        setGroups((prev) =>
          prev.map((item) =>
            String(item._id || item.id) === roomId
              ? { ...item, hasPendingRequest: true }
              : item
          )
        );
        if (onFeedback) {
          onFeedback(`Join request sent to "${group.name}".`, 'info');
        }
      }
    } catch (err) {
      setError(getApiErrorMessage(err, `Could not join "${group.name}".`));
    } finally {
      setBusyRoomId(null);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="discover-groups-title"
    >
      <DialogTitle
        id="discover-groups-title"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pb: 1.25,
          borderBottom: `1px solid ${theme.chat.border}`,
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center">
          <ExploreOutlinedIcon sx={{ color: theme.chat.accent }} />
          <Typography variant="h6" component="span" sx={{ fontSize: '1.08rem' }}>
            Browse &amp; Join Groups
          </Typography>
        </Stack>
        <IconButton
          size="small"
          onClick={onClose}
          aria-label="Close discover groups"
          sx={{ color: theme.chat.textSecondary }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ pt: '16px !important', pb: 2.5 }}>
        <TextField
          fullWidth
          size="small"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search public and private groups..."
          sx={{ mb: 2 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon
                  fontSize="small"
                  sx={{ color: theme.chat.textSecondary }}
                />
              </InputAdornment>
            ),
            sx: { borderRadius: '4px' },
          }}
        />

        {error && (
          <Alert severity="error" variant="outlined" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Box sx={{ minHeight: 220, maxHeight: 400, overflowY: 'auto' }}>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
              <CircularProgress size={24} color="primary" />
            </Box>
          ) : groups.length === 0 ? (
            <Box sx={{ py: 5, textAlign: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                {search.trim()
                  ? 'No groups match your search.'
                  : 'No groups found yet. Create the first one!'}
              </Typography>
            </Box>
          ) : (
            <Stack spacing={1}>
              {groups.map((group) => {
                const roomId = String(group._id || group.id || '');
                const isMember = Boolean(group.isMember);
                const isPrivate = Boolean(group.isPrivate);
                const hasPending = Boolean(group.hasPendingRequest);
                const memberCount = Number(group.memberCount ?? group.members?.length ?? 0);
                const isBusy = busyRoomId === roomId;

                return (
                  <Box
                    key={roomId}
                    sx={{
                      p: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1.5,
                      borderRadius: '4px',
                      border: `1px solid ${theme.chat.border}`,
                      backgroundColor: theme.chat.surface,
                    }}
                  >
                    <Stack
                      direction="row"
                      spacing={1.25}
                      alignItems="center"
                      sx={{ minWidth: 0, flex: 1 }}
                    >
                      <Avatar
                        variant="rounded"
                        sx={{
                          width: 38,
                          height: 38,
                          borderRadius: '4px',
                          backgroundColor: theme.chat.accentSoft,
                          border: `1px solid ${theme.chat.accentBorder}`,
                          color: theme.chat.accent,
                          flexShrink: 0,
                        }}
                      >
                        {isPrivate ? (
                          <LockOutlinedIcon fontSize="small" />
                        ) : (
                          <TagRoundedIcon fontSize="small" />
                        )}
                      </Avatar>

                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          alignItems="center"
                          flexWrap="wrap"
                        >
                          <Typography
                            variant="body2"
                            noWrap
                            sx={{ fontWeight: 600 }}
                          >
                            {group.name}
                          </Typography>
                          <Chip
                            size="small"
                            icon={
                              isPrivate ? (
                                <LockOutlinedIcon sx={{ fontSize: '12px !important' }} />
                              ) : (
                                <PublicRoundedIcon sx={{ fontSize: '12px !important' }} />
                              )
                            }
                            label={isPrivate ? 'Private' : 'Public'}
                            sx={{
                              height: 20,
                              borderRadius: '4px',
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              backgroundColor: theme.chat.panel,
                              border: `1px solid ${theme.chat.border}`,
                              color: isPrivate
                                ? theme.chat.warning
                                : theme.chat.accent,
                            }}
                          />
                        </Stack>

                        <Typography
                          variant="caption"
                          color="text.secondary"
                          noWrap
                          sx={{ display: 'block', mt: 0.25 }}
                        >
                          {memberCount} member{memberCount === 1 ? '' : 's'}
                          {group.description ? ` · ${group.description}` : ''}
                        </Typography>
                      </Box>
                    </Stack>

                    {/* Action button based on membership state */}
                    {isMember ? (
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => {
                          onOpenGroup(group);
                          onClose();
                        }}
                        sx={{ flexShrink: 0, borderRadius: '4px' }}
                      >
                        Open
                      </Button>
                    ) : hasPending ? (
                      <Chip
                        size="small"
                        label="Pending approval"
                        sx={{
                          flexShrink: 0,
                          borderRadius: '4px',
                          fontWeight: 600,
                          fontSize: '0.72rem',
                          backgroundColor: theme.chat.neutralSoft,
                          border: `1px solid ${theme.chat.border}`,
                          color: theme.chat.textSecondary,
                        }}
                      />
                    ) : (
                      <Button
                        size="small"
                        variant={isPrivate ? 'outlined' : 'contained'}
                        disabled={isBusy}
                        onClick={() => handleJoin(group)}
                        startIcon={
                          isBusy ? (
                            <CircularProgress size={14} color="inherit" />
                          ) : null
                        }
                        sx={{ flexShrink: 0, borderRadius: '4px' }}
                      >
                        {isPrivate ? 'Request to Join' : 'Join'}
                      </Button>
                    )}
                  </Box>
                );
              })}
            </Stack>
          )}
        </Box>
      </DialogContent>
    </Dialog>
  );
}

export default DiscoverGroupsDialog;
