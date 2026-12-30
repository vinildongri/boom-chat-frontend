import React from 'react';
import {
  Avatar,
  Badge,
  Box,
  Chip,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded';
import { getAvatarColor, getInitials } from '../theme/theme';

function OnlineUsersList({
  onlineUsers = [],
  currentUserId,
  activeRoomName = '',
  onClose,
  showCloseButton = false,
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;

  const sortedUsers = [...onlineUsers].sort((a, b) => {
    const aIsSelf = String(a.id) === String(currentUserId);
    const bIsSelf = String(b.id) === String(currentUserId);
    if (aIsSelf && !bIsSelf) return -1;
    if (!aIsSelf && bIsSelf) return 1;
    return (a.username || '').localeCompare(b.username || '');
  });

  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.chat.panel,
      }}
    >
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
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <PeopleOutlineRoundedIcon
            fontSize="small"
            sx={{ color: theme.chat.accent, flexShrink: 0 }}
          />
          <Typography variant="subtitle2" noWrap>
            Online
          </Typography>
          <Chip
            size="small"
            label={onlineUsers.length}
            sx={{
              height: 20,
              borderRadius: '4px',
              fontSize: '0.72rem',
              fontWeight: 700,
              backgroundColor: theme.chat.accentSoft,
              color: theme.chat.accent,
              border: `1px solid ${theme.chat.accentBorder}`,
            }}
          />
        </Stack>
        {showCloseButton && (
          <IconButton
            size="small"
            onClick={onClose}
            aria-label="Close online users panel"
            sx={{ color: theme.chat.textSecondary }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        )}
      </Box>

      {activeRoomName && (
        <Box sx={{ px: 2, pt: 1.5, pb: 0.75 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}
          >
            In {activeRoomName}
          </Typography>
        </Box>
      )}

      <Divider sx={{ borderColor: 'transparent' }} />

      <Box sx={{ flex: 1, overflowY: 'auto', px: 1, pb: 2 }}>
        {sortedUsers.length === 0 ? (
          <Box sx={{ px: 2, py: 4, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              No one else is online in this room right now.
            </Typography>
          </Box>
        ) : (
          <List dense disablePadding>
            {sortedUsers.map((member) => {
              const isSelf =
                currentUserId && String(member.id) === String(currentUserId);
              const color = getAvatarColor(member.username || member.id, mode);

              return (
                <ListItem
                  key={member.id}
                  sx={{
                    borderRadius: '4px',
                    px: 1,
                    py: 0.75,
                    mb: 0.25,
                    border: '1px solid transparent',
                    '&:hover': {
                      backgroundColor: theme.chat.surfaceHover,
                      borderColor: theme.chat.border,
                    },
                  }}
                >
                  <ListItemAvatar sx={{ minWidth: 44 }}>
                    <Badge
                      overlap="rectangular"
                      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                      variant="dot"
                      sx={{
                        '& .MuiBadge-badge': {
                          backgroundColor: theme.chat.online,
                          boxShadow: `0 0 0 2px ${theme.chat.panel}`,
                          width: 8,
                          height: 8,
                          borderRadius: '2px',
                        },
                      }}
                    >
                      <Avatar
                        variant="rounded"
                        sx={{
                          width: 34,
                          height: 34,
                          borderRadius: '4px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          backgroundColor: color,
                          color: theme.chat.avatarText,
                        }}
                      >
                        {getInitials(member.username)}
                      </Avatar>
                    </Badge>
                  </ListItemAvatar>
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Typography
                          variant="body2"
                          noWrap
                          sx={{ fontWeight: isSelf ? 600 : 500 }}
                        >
                          {member.username}
                        </Typography>
                        {isSelf && (
                          <Typography
                            variant="caption"
                            sx={{
                              color: theme.chat.accent,
                              fontWeight: 600,
                              fontSize: '0.7rem',
                            }}
                          >
                            (you)
                          </Typography>
                        )}
                      </Stack>
                    }
                    secondary={
                      <Typography variant="caption" color="text.secondary">
                        Active now
                      </Typography>
                    }
                  />
                </ListItem>
              );
            })}
          </List>
        )}
      </Box>
    </Box>
  );
}

export default OnlineUsersList;
