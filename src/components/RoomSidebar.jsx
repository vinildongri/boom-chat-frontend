import React, { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import ExploreOutlinedIcon from '@mui/icons-material/ExploreOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import MarkEmailUnreadOutlinedIcon from '@mui/icons-material/MarkEmailUnreadOutlined';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import TagRoundedIcon from '@mui/icons-material/TagRounded';
import apiClient from '../api/apiClient';
import { getAvatarColor, getInitials } from '../theme/theme';

function formatLastMessagePreview(lastMsg, currentUserId, fallbackText) {
  if (!lastMsg) return { text: fallbackText, italic: false };
  if (lastMsg.isDeletedForEveryone) {
    return { text: 'This message was deleted', italic: true };
  }
  const msgText = String(lastMsg.content ?? lastMsg.text ?? '');
  if (!msgText) {
    if (lastMsg.type === 'image') return { text: 'Photo', italic: false };
    if (lastMsg.type === 'video') return { text: 'Video', italic: false };
    if (lastMsg.type === 'audio') return { text: 'Audio', italic: false };
    if (lastMsg.type === 'file') return { text: 'Document', italic: false };
    if (lastMsg.type === 'call') return { text: 'Call', italic: false };
    return { text: fallbackText, italic: false };
  }
  if (lastMsg.type === 'system' || lastMsg.type === 'call') {
    return { text: msgText, italic: lastMsg.type === 'system' };
  }
  const isMine =
    currentUserId && lastMsg.senderId && String(lastMsg.senderId) === String(currentUserId);
  if (isMine) return { text: `You: ${msgText}`, italic: false };
  const sender = lastMsg.senderUsername || lastMsg.senderName || '';
  return { text: sender ? `${sender}: ${msgText}` : msgText, italic: false };
}

function formatRowTime(isoDate) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const isSameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();

  if (isSameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getConnectionMeta(status, tokens) {
  if (status === 'connected') {
    return { label: 'Live', color: tokens.online };
  }
  if (status === 'connecting') {
    return { label: 'Connecting...', color: tokens.warning };
  }
  if (status === 'error') {
    return { label: 'Offline', color: tokens.danger };
  }
  return { label: 'Disconnected', color: tokens.textSecondary };
}

function RoomSidebar({
  user,
  publicRooms = [],
  directUsers = [],
  directRoomIdByUserId = {},
  lastMessagesByRoom = {},
  activeRoom,
  filter = 'all',
  onFilterChange,
  loadingRooms = false,
  loadingUsers = false,
  startingDirectUserId = null,
  connectionStatus = 'disconnected',
  onSelectRoom,
  onOpenCreateRoom,
  onOpenDiscoverGroups,
  onOpenDmRequests,
  dmRequestsCount = 0,
  onStartDirectMessage,
  onOpenSettings,
  onLogout,
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const currentUserId = user?.id ? String(user.id) : '';
  const [search, setSearch] = useState('');
  const [peopleResults, setPeopleResults] = useState([]);
  const [searchingPeople, setSearchingPeople] = useState(false);

  const query = search.trim().toLowerCase();

  // Live backend search for any verified user via GET /users/search?q=
  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setPeopleResults([]);
      setSearchingPeople(false);
      return undefined;
    }

    let cancelled = false;
    setSearchingPeople(true);
    const timer = setTimeout(async () => {
      try {
        const data = await apiClient.get(
          `/users/search?q=${encodeURIComponent(trimmed)}`
        );
        if (cancelled) return;
        const payload = data?.data || data;
        const rawList = Array.isArray(payload?.users)
          ? payload.users
          : Array.isArray(payload)
          ? payload
          : [];
        const normalized = rawList
          .map((u) => {
            const id = String(u._id || u.id || '');
            if (!id) return null;
            return {
              id,
              _id: id,
              username: u.username || u.name || u.email || 'User',
              email: u.email || '',
              bio: u.bio || '',
              isPrivateAccount: Boolean(u.isPrivateAccount),
              isOnline: Boolean(u.isOnline),
              lastSeen: u.lastSeen || null,
              isBlockedByMe: Boolean(u.isBlockedByMe),
              hasBlockedMe: Boolean(u.hasBlockedMe),
              isDmApproved: Boolean(u.isDmApproved),
              hasPendingDmRequest: Boolean(u.hasPendingDmRequest),
              existingRoomId: u.existingRoomId || null,
            };
          })
          .filter(Boolean);
        setPeopleResults(normalized);
      } catch {
        if (!cancelled) setPeopleResults([]);
      } finally {
        if (!cancelled) setSearchingPeople(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  // Keep search result rows synced with live presence/block/pending state from directUsers.
  const mergedPeopleResults = useMemo(() => {
    if (!query) return [];
    const byId = new Map(directUsers.map((u) => [String(u.id), u]));
    return peopleResults.map((item) => {
      const live = byId.get(String(item.id));
      return live ? { ...item, ...live } : item;
    });
  }, [query, peopleResults, directUsers]);

  const filteredRooms = useMemo(() => {
    if (filter === 'direct') return [];
    if (!query) return publicRooms;
    return publicRooms.filter(
      (room) =>
        (room.name || '').toLowerCase().includes(query) ||
        (room.description || '').toLowerCase().includes(query)
    );
  }, [publicRooms, filter, query]);

  const filteredUsers = useMemo(() => {
    if (filter === 'rooms') return [];
    if (!query) return directUsers;
    return directUsers.filter(
      (member) =>
        (member.username || '').toLowerCase().includes(query) ||
        (member.email || '').toLowerCase().includes(query)
    );
  }, [directUsers, filter, query]);

  const connection = getConnectionMeta(connectionStatus, theme.chat);

  const filterTabs = [
    { key: 'all', label: 'All' },
    { key: 'rooms', label: 'Rooms' },
    { key: 'direct', label: 'Direct' },
  ];

  const isLoading =
    (filter !== 'direct' && loadingRooms) ||
    (filter !== 'rooms' && loadingUsers);

  const hasResults =
    filteredRooms.length > 0 ||
    filteredUsers.length > 0 ||
    mergedPeopleResults.length > 0;

  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.chat.panel,
        borderRight: `1px solid ${theme.chat.border}`,
      }}
    >
      {/* Clean header */}
      <Box
        sx={{
          height: 60,
          px: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: theme.chat.panel,
          borderBottom: `1px solid ${theme.chat.rowBorder}`,
          flexShrink: 0,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="h6"
            sx={{
              fontWeight: 700,
              fontSize: '1.15rem',
              lineHeight: 1.15,
              letterSpacing: '-0.025em',
              color: theme.chat.textPrimary,
            }}
          >
            boomchat
          </Typography>
          <Stack direction="row" spacing={0.6} alignItems="center" sx={{ mt: 0.15 }}>
            <Box
              sx={{
                width: 6,
                height: 6,
                borderRadius: '1px',
                backgroundColor: connection.color,
              }}
            />
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontSize: '0.68rem', lineHeight: 1 }}
            >
              {connection.label}
            </Typography>
          </Stack>
        </Box>

        <Stack direction="row" spacing={0.75} alignItems="center">
          <Tooltip title="Message Requests">
            <IconButton
              size="small"
              onClick={onOpenDmRequests}
              aria-label="Open message requests"
              sx={{
                width: 32,
                height: 32,
                borderRadius: '4px',
                color: dmRequestsCount > 0 ? theme.chat.accent : theme.chat.textPrimary,
                border: `1px solid ${dmRequestsCount > 0 ? theme.chat.accentBorder : theme.chat.border}`,
                '&:hover': {
                  backgroundColor: theme.chat.surfaceHover,
                  borderColor: theme.chat.accent,
                  color: theme.chat.accent,
                },
              }}
            >
              <Badge
                badgeContent={dmRequestsCount}
                color="primary"
                sx={{
                  '& .MuiBadge-badge': {
                    borderRadius: '2px',
                    fontSize: '0.62rem',
                    height: 15,
                    minWidth: 15,
                    px: 0.35,
                  },
                }}
              >
                <MarkEmailUnreadOutlinedIcon sx={{ fontSize: 17 }} />
              </Badge>
            </IconButton>
          </Tooltip>

          <Tooltip title="Browse / Join Groups">
            <IconButton
              size="small"
              onClick={onOpenDiscoverGroups}
              aria-label="Browse and join groups"
              sx={{
                width: 32,
                height: 32,
                borderRadius: '4px',
                color: theme.chat.textPrimary,
                border: `1px solid ${theme.chat.border}`,
                '&:hover': {
                  backgroundColor: theme.chat.surfaceHover,
                  borderColor: theme.chat.accent,
                  color: theme.chat.accent,
                },
              }}
            >
              <ExploreOutlinedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>

          <Tooltip title="New Group">
            <IconButton
              size="small"
              onClick={onOpenCreateRoom}
              aria-label="Create new room"
              sx={{
                width: 32,
                height: 32,
                borderRadius: '4px',
                color: theme.chat.textPrimary,
                border: `1px solid ${theme.chat.border}`,
                '&:hover': {
                  backgroundColor: theme.chat.surfaceHover,
                  borderColor: theme.chat.accent,
                  color: theme.chat.accent,
                },
              }}
            >
              <AddRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>

          <Tooltip title="Account settings">
            <IconButton
              size="small"
              onClick={onOpenSettings}
              aria-label="Open account settings"
              sx={{
                width: 32,
                height: 32,
                borderRadius: '4px',
                color: theme.chat.textSecondary,
                border: `1px solid ${theme.chat.border}`,
                '&:hover': {
                  backgroundColor: theme.chat.surfaceHover,
                  color: theme.chat.textPrimary,
                },
              }}
            >
              <SettingsOutlinedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>

          <Tooltip title="Log out">
            <IconButton
              size="small"
              onClick={onLogout}
              aria-label="Log out"
              sx={{
                width: 32,
                height: 32,
                borderRadius: '4px',
                color: theme.chat.textSecondary,
                border: `1px solid ${theme.chat.border}`,
                '&:hover': {
                  color: theme.chat.danger,
                  backgroundColor: theme.chat.dangerSoft,
                  borderColor: theme.chat.danger,
                },
              }}
            >
              <LogoutRoundedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>

      {/* Rectangular search bar */}
      <Box sx={{ px: 1.5, pt: 1.25, pb: 1 }}>
        <TextField
          fullWidth
          size="small"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search rooms or start a chat"
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon
                  fontSize="small"
                  sx={{ color: theme.chat.textSecondary }}
                />
              </InputAdornment>
            ),
            sx: {
              borderRadius: '4px',
              backgroundColor: theme.chat.surface,
              fontSize: '0.84rem',
              '& .MuiOutlinedInput-notchedOutline': {
                borderColor: theme.chat.border,
              },
            },
          }}
        />
      </Box>

      {/* Compact filter tabs/chips directly under search bar */}
      <Box
        sx={{
          px: 1.5,
          pb: 1.15,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          borderBottom: `1px solid ${theme.chat.rowBorder}`,
        }}
      >
        {filterTabs.map((item) => {
          const active = filter === item.key;
          return (
            <Box
              key={item.key}
              component="button"
              type="button"
              onClick={() => onFilterChange && onFilterChange(item.key)}
              sx={{
                px: 1.25,
                py: 0.5,
                fontSize: '0.76rem',
                fontWeight: active ? 600 : 500,
                fontFamily: 'inherit',
                borderRadius: '4px',
                cursor: 'pointer',
                border: `1px solid ${active ? theme.chat.accentBorder : theme.chat.border}`,
                backgroundColor: active ? theme.chat.accentSoft : 'transparent',
                color: active ? theme.chat.accent : theme.chat.textSecondary,
                transition: 'background-color 140ms ease, color 140ms ease',
                '&:hover': {
                  backgroundColor: active
                    ? theme.chat.accentSoftHover
                    : theme.chat.surfaceHover,
                  color: active ? theme.chat.accent : theme.chat.textPrimary,
                },
              }}
            >
              {item.label}
            </Box>
          );
        })}

        <Tooltip title="Create new room">
          <Box
            component="button"
            type="button"
            onClick={onOpenCreateRoom}
            aria-label="Add room"
            sx={{
              px: 0.9,
              py: 0.45,
              minWidth: 30,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '4px',
              cursor: 'pointer',
              border: `1px solid ${theme.chat.border}`,
              backgroundColor: 'transparent',
              color: theme.chat.textSecondary,
              '&:hover': {
                backgroundColor: theme.chat.surfaceHover,
                color: theme.chat.accent,
                borderColor: theme.chat.accentBorder,
              },
            }}
          >
            <AddRoundedIcon sx={{ fontSize: 16 }} />
          </Box>
        </Tooltip>
      </Box>

      {/* Scrollable chat/room rows separated by subtle 1px borders */}
      <Box sx={{ flex: 1, overflowY: 'auto' }}>
        {isLoading && !hasResults ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress size={20} color="primary" />
          </Box>
        ) : !hasResults && !searchingPeople ? (
          <Box sx={{ px: 2.5, py: 4, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              {query
                ? 'No matching rooms or people.'
                : filter === 'rooms'
                ? 'No public rooms yet. Click + to create one.'
                : filter === 'direct'
                ? 'No other users available yet.'
                : 'No rooms or users found.'}
            </Typography>
          </Box>
        ) : (
          <List disablePadding>
            {filteredRooms.map((room) => {
              const isSelected =
                activeRoom && String(activeRoom.id) === String(room.id);
              const lastMsg =
                lastMessagesByRoom[String(room.id)] || room.lastMessage || null;
              const preview = formatLastMessagePreview(
                lastMsg,
                currentUserId,
                room.description || (room.isPrivate ? 'Private group' : 'Public group')
              );
              const unreadCount = Number(room.unreadCount || 0);
              const pendingCount = Number(room.pendingRequestsCount || 0);
              const rowTimestamp = lastMsg?.timestamp || lastMsg?.createdAt;

              return (
                <ListItemButton
                  key={`room-${room.id}`}
                  selected={isSelected}
                  onClick={() => onSelectRoom(room)}
                  sx={{
                    py: 1.15,
                    px: 1.75,
                    borderBottom: `1px solid ${theme.chat.rowBorder}`,
                    borderLeft: isSelected
                      ? `3px solid ${theme.chat.accent}`
                      : '3px solid transparent',
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 50 }}>
                    <Badge
                      badgeContent={room.isAdmin && pendingCount > 0 ? pendingCount : 0}
                      color="primary"
                      overlap="rectangular"
                      sx={{
                        '& .MuiBadge-badge': {
                          borderRadius: '2px',
                          fontSize: '0.62rem',
                          height: 16,
                          minWidth: 16,
                          px: 0.4,
                        },
                      }}
                    >
                      <Avatar
                        variant="rounded"
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: '4px',
                          backgroundColor: isSelected
                            ? theme.chat.accentSoft
                            : theme.chat.neutralSoft,
                          border: `1px solid ${
                            isSelected ? theme.chat.accentBorder : theme.chat.border
                          }`,
                          color: isSelected
                            ? theme.chat.accent
                            : theme.chat.textSecondary,
                        }}
                      >
                        {room.isPrivate ? (
                          <LockOutlinedIcon fontSize="small" />
                        ) : (
                          <TagRoundedIcon fontSize="small" />
                        )}
                      </Avatar>
                    </Badge>
                  </ListItemIcon>
                  <ListItemText
                    primary={
                      <Stack
                        direction="row"
                        alignItems="baseline"
                        justifyContent="space-between"
                        spacing={1}
                      >
                        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            noWrap
                            sx={{
                              fontWeight: isSelected || unreadCount > 0 ? 700 : 600,
                              fontSize: '0.92rem',
                              color: theme.chat.textPrimary,
                            }}
                          >
                            {room.name}
                          </Typography>
                          {room.activeCall && (
                            <Tooltip title="Ongoing call">
                              <CallRoundedIcon
                                sx={{ fontSize: 14, color: theme.chat.online, flexShrink: 0 }}
                              />
                            </Tooltip>
                          )}
                        </Stack>
                        {rowTimestamp && (
                          <Typography
                            variant="caption"
                            sx={{
                              fontSize: '0.68rem',
                              flexShrink: 0,
                              color:
                                unreadCount > 0
                                  ? theme.chat.accent
                                  : theme.chat.textSecondary,
                              fontWeight: unreadCount > 0 ? 600 : 400,
                            }}
                          >
                            {formatRowTime(rowTimestamp)}
                          </Typography>
                        )}
                      </Stack>
                    }
                    secondary={
                      <Stack
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        spacing={1}
                        sx={{ mt: 0.25 }}
                      >
                        <Typography
                          variant="caption"
                          noWrap
                          color="text.secondary"
                          sx={{
                            fontSize: '0.78rem',
                            fontStyle: preview.italic ? 'italic' : 'normal',
                            fontWeight: unreadCount > 0 ? 600 : 400,
                          }}
                        >
                          {preview.text}
                        </Typography>
                        {unreadCount > 0 && (
                          <Box
                            aria-label={`${unreadCount} unread`}
                            sx={{
                              minWidth: 19,
                              height: 19,
                              px: 0.5,
                              borderRadius: '999px',
                              backgroundColor: theme.chat.accent,
                              color: theme.chat.accentContrast,
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </Box>
                        )}
                      </Stack>
                    }
                  />
                </ListItemButton>
              );
            })}

            {/* Live People Search Section via GET /users/search?q= */}
            {query && (
              <>
                <Box
                  sx={{
                    px: 1.75,
                    py: 0.75,
                    backgroundColor: theme.chat.surface,
                    borderBottom: `1px solid ${theme.chat.rowBorder}`,
                  }}
                >
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      fontSize: '0.68rem',
                    }}
                  >
                    People {searchingPeople ? '(searching...)' : `(${mergedPeopleResults.length})`}
                  </Typography>
                </Box>
                {mergedPeopleResults.map((person) => {
                  const isStarting =
                    startingDirectUserId &&
                    String(startingDirectUserId) === String(person.id);
                  const needsApproval = Boolean(
                    person.isPrivateAccount &&
                      !person.isDmApproved &&
                      !person.existingRoomId
                  );
                  const avatarColor = getAvatarColor(person.username || person.id, mode);

                  return (
                    <Box
                      key={`search-person-${person.id}`}
                      sx={{
                        py: 1.05,
                        px: 1.75,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1,
                        borderBottom: `1px solid ${theme.chat.rowBorder}`,
                      }}
                    >
                      <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                        <Badge
                          overlap="rectangular"
                          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                          variant="dot"
                          invisible={!person.isOnline}
                          sx={{
                            flexShrink: 0,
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
                              width: 36,
                              height: 36,
                              borderRadius: '4px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              backgroundColor: avatarColor,
                              color: theme.chat.avatarText,
                            }}
                          >
                            {getInitials(person.username)}
                          </Avatar>
                        </Badge>
                        <Box sx={{ minWidth: 0 }}>
                          <Stack direction="row" spacing={0.5} alignItems="center">
                            <Typography variant="body2" noWrap sx={{ fontWeight: 600, fontSize: '0.86rem' }}>
                              {person.username}
                            </Typography>
                            {person.isPrivateAccount && (
                              <Chip
                                size="small"
                                icon={<LockOutlinedIcon sx={{ fontSize: '10px !important' }} />}
                                label="Private"
                                sx={{
                                  height: 17,
                                  borderRadius: '4px',
                                  fontSize: '0.62rem',
                                  backgroundColor: theme.chat.neutralSoft,
                                  color: theme.chat.textSecondary,
                                }}
                              />
                            )}
                          </Stack>
                          <Typography variant="caption" noWrap color="text.secondary" sx={{ display: 'block', fontSize: '0.72rem' }}>
                            {person.bio || person.email || 'Verified user'}
                          </Typography>
                        </Box>
                      </Stack>

                      {person.isBlockedByMe ? (
                        <Chip
                          size="small"
                          label="Blocked"
                          sx={{
                            height: 22,
                            borderRadius: '4px',
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            backgroundColor: theme.chat.dangerSoft,
                            color: theme.chat.danger,
                            flexShrink: 0,
                          }}
                        />
                      ) : person.hasPendingDmRequest ? (
                        <Chip
                          size="small"
                          label="Pending"
                          sx={{
                            height: 22,
                            borderRadius: '4px',
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            backgroundColor: theme.chat.neutralSoft,
                            border: `1px solid ${theme.chat.border}`,
                            color: theme.chat.textSecondary,
                            flexShrink: 0,
                          }}
                        />
                      ) : (
                        <Button
                          size="small"
                          variant={needsApproval ? 'outlined' : 'contained'}
                          disabled={Boolean(isStarting || person.hasBlockedMe)}
                          onClick={() => onStartDirectMessage(person)}
                          sx={{
                            minWidth: 0,
                            px: 1.15,
                            py: 0.35,
                            fontSize: '0.72rem',
                            borderRadius: '4px',
                            flexShrink: 0,
                          }}
                        >
                          {isStarting ? '...' : needsApproval ? 'Request' : 'Message'}
                        </Button>
                      )}
                    </Box>
                  );
                })}
              </>
            )}

            {!query && filteredUsers.map((member) => {
              const mappedRoomId = directRoomIdByUserId[String(member.id)];
              const lastMsg = mappedRoomId
                ? lastMessagesByRoom[String(mappedRoomId)]
                : null;
              const isSelected =
                activeRoom?.isDirect &&
                activeRoom?.directUserId &&
                String(activeRoom.directUserId) === String(member.id);
              const isStarting =
                startingDirectUserId &&
                String(startingDirectUserId) === String(member.id);
              const avatarColor = getAvatarColor(member.username || member.id, mode);

              const previewInfo = isStarting
                ? { text: 'Opening chat...', italic: false }
                : member.isBlockedByMe
                ? { text: 'Blocked', italic: false }
                : member.hasPendingDmRequest
                ? { text: 'Message request pending', italic: true }
                : lastMsg
                ? formatLastMessagePreview(lastMsg, currentUserId, member.bio || 'Direct message')
                : member.isPrivateAccount
                ? { text: 'Private account', italic: false }
                : { text: member.bio || member.email || 'Direct message', italic: false };

              const rowTimestamp = lastMsg?.timestamp || lastMsg?.createdAt;

              return (
                <ListItemButton
                  key={`user-${member.id}`}
                  selected={isSelected}
                  disabled={Boolean(isStarting || member.hasPendingDmRequest)}
                  onClick={() => onStartDirectMessage(member)}
                  sx={{
                    py: 1.15,
                    px: 1.75,
                    borderBottom: `1px solid ${theme.chat.rowBorder}`,
                    borderLeft: isSelected
                      ? `3px solid ${theme.chat.accent}`
                      : '3px solid transparent',
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 50 }}>
                    <Badge
                      overlap="rectangular"
                      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                      variant="dot"
                      invisible={!member.isOnline}
                      sx={{
                        '& .MuiBadge-badge': {
                          backgroundColor: theme.chat.online,
                          boxShadow: `0 0 0 2px ${theme.chat.panel}`,
                          width: 9,
                          height: 9,
                          borderRadius: '2px',
                        },
                      }}
                    >
                      <Avatar
                        variant="rounded"
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: '4px',
                          fontSize: '0.84rem',
                          fontWeight: 700,
                          backgroundColor: avatarColor,
                          color: theme.chat.avatarText,
                        }}
                      >
                        {getInitials(member.username)}
                      </Avatar>
                    </Badge>
                  </ListItemIcon>
                  <ListItemText
                    primary={
                      <Stack
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        spacing={1}
                      >
                        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            noWrap
                            sx={{
                              fontWeight: isSelected ? 700 : 600,
                              fontSize: '0.92rem',
                              color: theme.chat.textPrimary,
                            }}
                          >
                            {member.username}
                          </Typography>
                          {member.isPrivateAccount && (
                            <LockOutlinedIcon
                              sx={{ fontSize: 13, color: theme.chat.textSecondary, flexShrink: 0 }}
                            />
                          )}
                        </Stack>
                        {member.hasPendingDmRequest ? (
                          <Chip
                            size="small"
                            label="Pending"
                            sx={{
                              height: 18,
                              borderRadius: '4px',
                              fontSize: '0.64rem',
                              fontWeight: 600,
                              backgroundColor: theme.chat.neutralSoft,
                              border: `1px solid ${theme.chat.border}`,
                              color: theme.chat.textSecondary,
                            }}
                          />
                        ) : member.isBlockedByMe ? (
                          <Chip
                            size="small"
                            label="Blocked"
                            sx={{
                              height: 18,
                              borderRadius: '4px',
                              fontSize: '0.64rem',
                              fontWeight: 600,
                              backgroundColor: theme.chat.dangerSoft,
                              color: theme.chat.danger,
                            }}
                          />
                        ) : rowTimestamp ? (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ fontSize: '0.68rem', flexShrink: 0 }}
                          >
                            {formatRowTime(rowTimestamp)}
                          </Typography>
                        ) : null}
                      </Stack>
                    }
                    secondary={
                      <Typography
                        variant="caption"
                        noWrap
                        color="text.secondary"
                        sx={{
                          display: 'block',
                          fontSize: '0.78rem',
                          mt: 0.25,
                          fontStyle: previewInfo.italic ? 'italic' : 'normal',
                        }}
                      >
                        {previewInfo.text}
                      </Typography>
                    }
                  />
                  {isStarting && (
                    <CircularProgress size={14} color="primary" sx={{ ml: 1 }} />
                  )}
                </ListItemButton>
              );
            })}
          </List>
        )}
      </Box>

      {/* Signed-in user compact footer (visible on mobile where slim rail is hidden) */}
      <Box
        sx={{
          display: { xs: 'flex', md: 'none' },
          px: 1.75,
          py: 1.15,
          backgroundColor: theme.chat.surface,
          borderTop: `1px solid ${theme.chat.border}`,
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          flexShrink: 0,
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
          <Avatar
            variant="rounded"
            sx={{
              width: 32,
              height: 32,
              borderRadius: '4px',
              fontSize: '0.76rem',
              fontWeight: 700,
              backgroundColor: getAvatarColor(user?.username || user?.id, mode),
              color: theme.chat.avatarText,
            }}
          >
            {getInitials(user?.username)}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap sx={{ fontWeight: 600, lineHeight: 1.2 }}>
              {user?.username || 'User'}
            </Typography>
            <Typography
              variant="caption"
              noWrap
              color="text.secondary"
              sx={{ display: 'block', fontSize: '0.7rem' }}
            >
              {user?.email || 'Signed in'}
            </Typography>
          </Box>
        </Stack>
      </Box>
    </Box>
  );
}

export default RoomSidebar;
