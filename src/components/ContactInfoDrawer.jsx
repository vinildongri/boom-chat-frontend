import React, { useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  IconButton,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import CleaningServicesOutlinedIcon from '@mui/icons-material/CleaningServicesOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import { getApiErrorMessage } from '../api/apiClient';
import { getAvatarColor, getInitials } from '../theme/theme';

export function formatLastSeen(lastSeen) {
  if (!lastSeen) return 'offline';
  const date = new Date(lastSeen);
  if (Number.isNaN(date.getTime())) return 'offline';

  const now = new Date();
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);

  const timeStr = date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const isSameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (isSameDay(date, now)) {
    return `last seen today at ${timeStr}`;
  }
  if (isSameDay(date, yesterday)) {
    return `last seen yesterday at ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
  return `last seen ${dateStr} at ${timeStr}`;
}

function ContactInfoDrawer({
  open,
  room,
  onClose,
  onToggleBlockUser,
  onClearChat,
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!room || !room.isDirect) return null;

  const otherUser = room.otherUser || {};
  const targetUserId = String(
    room.directUserId || otherUser._id || otherUser.id || ''
  );
  const displayName = otherUser.username || room.name || 'User';
  const email = otherUser.email || '';
  const bio = (otherUser.bio || '').trim() || 'Hey there! I am using BoomChat.';
  const isPrivate = Boolean(otherUser.isPrivateAccount);
  const isOnline = Boolean(otherUser.isOnline);
  const isBlockedByMe = Boolean(room.isBlockedByMe);
  const statusText = isOnline ? 'online' : formatLastSeen(otherUser.lastSeen);

  const handleBlockToggle = async () => {
    if (!targetUserId || !onToggleBlockUser || busy) return;
    setBusy(true);
    setError('');
    try {
      await onToggleBlockUser(targetUserId, !isBlockedByMe);
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          isBlockedByMe ? 'Could not unblock user.' : 'Could not block user.'
        )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleClearForMe = async () => {
    const roomId = String(room._id || room.id || '');
    if (!roomId || !onClearChat || busy) return;
    setBusy(true);
    setError('');
    try {
      await onClearChat(roomId, 'me');
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not clear chat.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: 330,
          maxWidth: '92vw',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: theme.chat.panel,
          borderLeft: `1px solid ${theme.chat.border}`,
        },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          height: 60,
          px: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: theme.chat.surface,
          borderBottom: `1px solid ${theme.chat.border}`,
          flexShrink: 0,
        }}
      >
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          Contact Info
        </Typography>
        <IconButton
          size="small"
          onClick={onClose}
          aria-label="Close contact info"
          sx={{ color: theme.chat.textSecondary }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Box>

      {/* Body */}
      <Box sx={{ flex: 1, overflowY: 'auto', p: 2 }}>
        <Stack spacing={1.25} alignItems="center" sx={{ pb: 2, textAlign: 'center' }}>
          <Badge
            overlap="rectangular"
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            variant="dot"
            invisible={!isOnline}
            sx={{
              '& .MuiBadge-badge': {
                backgroundColor: theme.chat.online,
                boxShadow: `0 0 0 2px ${theme.chat.panel}`,
                width: 11,
                height: 11,
                borderRadius: '2px',
              },
            }}
          >
            <Avatar
              variant="rounded"
              sx={{
                width: 68,
                height: 68,
                borderRadius: '4px',
                fontSize: '1.35rem',
                fontWeight: 700,
                backgroundColor: getAvatarColor(displayName, mode),
                color: theme.chat.avatarText,
              }}
            >
              {getInitials(displayName)}
            </Avatar>
          </Badge>

          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700, fontSize: '1.12rem' }}>
              {displayName}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                mt: 0.25,
                fontWeight: isOnline ? 600 : 400,
                color: isOnline ? theme.chat.online : theme.chat.textSecondary,
              }}
            >
              {statusText}
            </Typography>
            {email && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mt: 0.25 }}
              >
                {email}
              </Typography>
            )}
          </Box>

          <Chip
            size="small"
            icon={
              isPrivate ? (
                <LockOutlinedIcon sx={{ fontSize: '12px !important' }} />
              ) : (
                <PublicRoundedIcon sx={{ fontSize: '12px !important' }} />
              )
            }
            label={isPrivate ? 'Private Account' : 'Public Account'}
            sx={{
              height: 22,
              borderRadius: '4px',
              fontSize: '0.7rem',
              fontWeight: 600,
              backgroundColor: theme.chat.surface,
              border: `1px solid ${theme.chat.border}`,
              color: isPrivate ? theme.chat.warning : theme.chat.accent,
            }}
          />
        </Stack>

        {error && (
          <Alert severity="error" variant="outlined" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Divider sx={{ my: 1.5, borderColor: theme.chat.rowBorder }} />

        {/* About (bio) section */}
        <Box
          sx={{
            p: 1.5,
            borderRadius: '4px',
            border: `1px solid ${theme.chat.border}`,
            backgroundColor: theme.chat.surface,
          }}
        >
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              display: 'block',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              mb: 0.5,
            }}
          >
            About
          </Typography>
          <Typography variant="body2" sx={{ lineHeight: 1.45, fontSize: '0.88rem' }}>
            {bio}
          </Typography>
        </Box>
      </Box>

      {/* Footer actions */}
      <Box
        sx={{
          p: 2,
          borderTop: `1px solid ${theme.chat.border}`,
          backgroundColor: theme.chat.surface,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        {onClearChat && (
          <Button
            fullWidth
            size="small"
            variant="outlined"
            color="inherit"
            disabled={busy}
            startIcon={<CleaningServicesOutlinedIcon fontSize="small" />}
            onClick={handleClearForMe}
            sx={{
              borderRadius: '4px',
              borderColor: theme.chat.border,
              color: theme.chat.textSecondary,
            }}
          >
            Clear chat for me
          </Button>
        )}

        {targetUserId && (
          <Button
            fullWidth
            variant={isBlockedByMe ? 'contained' : 'outlined'}
            color={isBlockedByMe ? 'primary' : 'error'}
            disabled={busy}
            startIcon={<BlockOutlinedIcon fontSize="small" />}
            onClick={handleBlockToggle}
            sx={{ borderRadius: '4px' }}
          >
            {busy
              ? 'Please wait...'
              : isBlockedByMe
              ? 'Unblock User'
              : 'Block User'}
          </Button>
        )}
      </Box>
    </Drawer>
  );
}

export default ContactInfoDrawer;
