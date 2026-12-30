import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CleaningServicesOutlinedIcon from '@mui/icons-material/CleaningServicesOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ExitToAppRoundedIcon from '@mui/icons-material/ExitToAppRounded';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined';
import PersonRemoveOutlinedIcon from '@mui/icons-material/PersonRemoveOutlined';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import RemoveModeratorOutlinedIcon from '@mui/icons-material/RemoveModeratorOutlined';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TagRoundedIcon from '@mui/icons-material/TagRounded';
import apiClient, { getApiErrorMessage } from '../api/apiClient';
import { getAvatarColor, getInitials } from '../theme/theme';

function getId(entity) {
  if (!entity) return '';
  if (typeof entity === 'string') return entity;
  return String(entity._id || entity.id || entity.userId || '');
}

function getUsername(entity) {
  if (!entity || typeof entity === 'string') return 'Unknown';
  return entity.username || entity.name || entity.email || 'Unknown';
}

function isDefaultGeneralRoom(room) {
  if (!room) return false;
  return String(room.name || '').trim().toLowerCase() === 'general' && !room.isDirect;
}

function GroupInfoDrawer({
  open,
  room,
  currentUserId,
  directoryUsers = [],
  onClose,
  onRoomUpdated,
  onRoomLeft,
  onRoomDeleted,
  onClearChat,
  onFeedback,
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;

  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [makeAdminMap, setMakeAdminMap] = useState({});
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmClearEveryoneOpen, setConfirmClearEveryoneOpen] = useState(false);

  const roomId = getId(room);
  const ownerId = getId(room?.ownerId || room?.owner);
  const isOwner = Boolean(
    room?.isOwner || (ownerId && currentUserId && ownerId === String(currentUserId))
  );
  const adminIdSet = useMemo(() => {
    const set = new Set();
    if (Array.isArray(room?.adminIds)) {
      room.adminIds.forEach((id) => set.add(String(getId(id))));
    }
    if (Array.isArray(room?.admins)) {
      room.admins.forEach((adm) => set.add(String(getId(adm))));
    }
    if (ownerId) set.add(String(ownerId));
    return set;
  }, [room?.adminIds, room?.admins, ownerId]);

  const isAdmin = Boolean(
    room?.isAdmin || isOwner || (currentUserId && adminIdSet.has(String(currentUserId)))
  );
  const isGeneral = isDefaultGeneralRoom(room);

  const members = useMemo(() => {
    if (!Array.isArray(room?.members)) return [];
    const seen = new Set();
    const list = [];
    room.members.forEach((m) => {
      const id = getId(m);
      if (!id || seen.has(id)) return;
      seen.add(id);
      list.push({
        id,
        username: getUsername(m),
        email: typeof m === 'object' ? m.email || '' : '',
        bio: typeof m === 'object' ? (m.bio || '').trim() : '',
        isOnline: typeof m === 'object' ? Boolean(m.isOnline) : false,
        lastSeen: typeof m === 'object' ? m.lastSeen || null : null,
        isMemberOwner: ownerId && id === String(ownerId),
        isMemberAdmin: adminIdSet.has(id),
      });
    });
    return list.sort((a, b) => {
      if (a.isMemberOwner !== b.isMemberOwner) return a.isMemberOwner ? -1 : 1;
      if (a.isMemberAdmin !== b.isMemberAdmin) return a.isMemberAdmin ? -1 : 1;
      return a.username.localeCompare(b.username);
    });
  }, [room?.members, ownerId, adminIdSet]);

  const memberIdSet = useMemo(() => new Set(members.map((m) => m.id)), [members]);

  // Live search verified users to add to the group.
  useEffect(() => {
    if (!open || !roomId || !isAdmin || room?.isDirect) {
      setSearchResults([]);
      return undefined;
    }

    const query = memberSearch.trim();
    if (!query) {
      setSearchResults(directoryUsers.filter((u) => !memberIdSet.has(String(u.id))).slice(0, 6));
      return undefined;
    }

    let cancelled = false;
    setSearchingUsers(true);
    const timer = setTimeout(async () => {
      try {
        const data = await apiClient.get(
          `/users?search=${encodeURIComponent(query)}&excludeSelf=true`
        );
        if (cancelled) return;
        const payload = data?.data || data;
        const rawList = Array.isArray(payload?.users)
          ? payload.users
          : Array.isArray(payload)
          ? payload
          : [];
        const filtered = rawList
          .map((u) => ({
            id: getId(u),
            username: getUsername(u),
            email: u.email || '',
          }))
          .filter((u) => u.id && !memberIdSet.has(u.id));
        setSearchResults(filtered);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchingUsers(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, roomId, isAdmin, room?.isDirect, memberSearch, directoryUsers, memberIdSet]);

  const loadRequests = useCallback(async () => {
    if (!open || !roomId || !isAdmin || room?.isDirect) {
      setRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const data = await apiClient.get(`/rooms/${encodeURIComponent(roomId)}/requests`);
      const payload = data?.data || data;
      const list = Array.isArray(payload?.requests)
        ? payload.requests
        : Array.isArray(payload)
        ? payload
        : [];
      setRequests(list);
    } catch {
      if (Array.isArray(room?.joinRequests)) {
        setRequests(room.joinRequests);
      }
    } finally {
      setLoadingRequests(false);
    }
  }, [open, roomId, isAdmin, room?.isDirect, room?.joinRequests]);

  useEffect(() => {
    if (open) {
      setError('');
      setMemberSearch('');
      setMakeAdminMap({});
      loadRequests();
    }
  }, [open, roomId, room?.pendingRequestsCount, loadRequests]);

  const handleToggleSetting = async (field, nextValue) => {
    if (!roomId || busyAction) return;
    setBusyAction(`setting-${field}`);
    setError('');
    try {
      const data = await apiClient.patch(`/rooms/${encodeURIComponent(roomId)}/settings`, {
        [field]: nextValue,
      });
      const updated = data?.room || data?.data?.room || data;
      if (updated && onRoomUpdated) onRoomUpdated(updated);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update group settings.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleAddMember = async (targetUser) => {
    const targetId = targetUser?.id;
    if (!roomId || !targetId || busyAction) return;
    const makeAdmin = Boolean(makeAdminMap[targetId]);
    setBusyAction(`add-${targetId}`);
    setError('');
    try {
      const data = await apiClient.post(`/rooms/${encodeURIComponent(roomId)}/members`, {
        userId: targetId,
        makeAdmin,
      });
      const updated = data?.room || data?.data?.room || data;
      if (updated && onRoomUpdated) onRoomUpdated(updated);
      setMakeAdminMap((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      if (onFeedback) {
        onFeedback(
          makeAdmin
            ? `Added ${targetUser.username} as an admin.`
            : `Added ${targetUser.username} to the group.`,
          'success'
        );
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not add member.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleClearChatClick = async (scope) => {
    if (!roomId || !onClearChat || busyAction) return;
    setBusyAction(`clear-${scope}`);
    setError('');
    try {
      await onClearChat(roomId, scope);
      setConfirmClearEveryoneOpen(false);
    } catch (err) {
      setConfirmClearEveryoneOpen(false);
      setError(getApiErrorMessage(err, 'Could not clear chat.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleRoleChange = async (memberId, nextRole) => {
    if (!roomId || !memberId || busyAction) return;
    setBusyAction(`role-${memberId}`);
    setError('');
    try {
      const data = await apiClient.patch(
        `/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(memberId)}/role`,
        { role: nextRole }
      );
      const updated = data?.room || data?.data?.room || data;
      if (updated && onRoomUpdated) onRoomUpdated(updated);
      if (onFeedback) {
        onFeedback(
          nextRole === 'admin' ? 'Member promoted to Admin.' : 'Admin demoted to Member.',
          'success'
        );
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update member role.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleRemoveMember = async (member) => {
    if (!roomId || !member?.id || busyAction) return;
    setBusyAction(`remove-${member.id}`);
    setError('');
    try {
      const data = await apiClient.delete(
        `/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(member.id)}`
      );
      const updated = data?.room || data?.data?.room || data;
      if (updated && onRoomUpdated) onRoomUpdated(updated);
      if (onFeedback) onFeedback(`Removed ${member.username} from group.`, 'info');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not remove member.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleResolveRequest = async (reqUser, action) => {
    const reqUserId = getId(reqUser);
    if (!roomId || !reqUserId || busyAction) return;
    setBusyAction(`req-${reqUserId}-${action}`);
    setError('');
    try {
      const data = await apiClient.post(
        `/rooms/${encodeURIComponent(roomId)}/requests/${encodeURIComponent(reqUserId)}`,
        { action }
      );
      const updated = data?.room || data?.data?.room;
      setRequests((prev) => prev.filter((item) => getId(item.user || item) !== reqUserId));
      if (updated && onRoomUpdated) onRoomUpdated(updated);
      if (onFeedback) {
        onFeedback(
          action === 'approve'
            ? `Approved ${getUsername(reqUser)}.`
            : `Rejected ${getUsername(reqUser)}.`,
          action === 'approve' ? 'success' : 'info'
        );
      }
    } catch (err) {
      setError(getApiErrorMessage(err, `Could not ${action} join request.`));
    } finally {
      setBusyAction('');
    }
  };

  const handleLeaveGroup = async () => {
    if (!roomId || busyAction) return;
    setBusyAction('leave');
    setError('');
    try {
      await apiClient.post(`/rooms/${encodeURIComponent(roomId)}/leave`);
      onClose();
      if (onRoomLeft) onRoomLeft(roomId, room?.name);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not leave group.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleDeleteGroup = async () => {
    if (!roomId || busyAction) return;
    setBusyAction('delete');
    setError('');
    try {
      await apiClient.delete(`/rooms/${encodeURIComponent(roomId)}`);
      setConfirmDeleteOpen(false);
      onClose();
      if (onRoomDeleted) onRoomDeleted(roomId, room?.name);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(getApiErrorMessage(err, 'Could not delete group.'));
    } finally {
      setBusyAction('');
    }
  };

  if (!room || room.isDirect) return null;

  return (
    <>
      <Drawer
        anchor="right"
        open={open}
        onClose={onClose}
        PaperProps={{
          sx: {
            width: 340,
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
            Group Info
          </Typography>
          <IconButton
            size="small"
            onClick={onClose}
            aria-label="Close group info"
            sx={{ color: theme.chat.textSecondary }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* Scrollable content */}
        <Box sx={{ flex: 1, overflowY: 'auto', p: 2 }}>
          {/* Group Identity */}
          <Stack spacing={1.25} alignItems="center" sx={{ pb: 2, textAlign: 'center' }}>
            <Avatar
              variant="rounded"
              sx={{
                width: 56,
                height: 56,
                borderRadius: '4px',
                backgroundColor: theme.chat.accentSoft,
                border: `1px solid ${theme.chat.accentBorder}`,
                color: theme.chat.accent,
              }}
            >
              {room.isPrivate ? (
                <LockOutlinedIcon fontSize="medium" />
              ) : (
                <TagRoundedIcon fontSize="medium" />
              )}
            </Avatar>

            <Box>
              <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 700 }}>
                {room.name}
              </Typography>
              <Stack
                direction="row"
                spacing={0.75}
                justifyContent="center"
                alignItems="center"
                sx={{ mt: 0.5 }}
              >
                <Chip
                  size="small"
                  icon={
                    room.isPrivate ? (
                      <LockOutlinedIcon sx={{ fontSize: '12px !important' }} />
                    ) : (
                      <PublicRoundedIcon sx={{ fontSize: '12px !important' }} />
                    )
                  }
                  label={room.isPrivate ? 'Private Group' : 'Public Group'}
                  sx={{
                    height: 22,
                    borderRadius: '4px',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    backgroundColor: theme.chat.surface,
                    border: `1px solid ${theme.chat.border}`,
                    color: room.isPrivate ? theme.chat.warning : theme.chat.accent,
                  }}
                />
                <Chip
                  size="small"
                  label={`${members.length || room.memberCount || 0} members`}
                  sx={{
                    height: 22,
                    borderRadius: '4px',
                    fontSize: '0.7rem',
                    backgroundColor: theme.chat.surface,
                    border: `1px solid ${theme.chat.border}`,
                    color: theme.chat.textSecondary,
                  }}
                />
              </Stack>
            </Box>

            {room.description && (
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.84rem' }}>
                {room.description}
              </Typography>
            )}
          </Stack>

          {error && (
            <Alert severity="error" variant="outlined" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          {/* Admin / Owner Settings */}
          {isAdmin && (
            <>
              <Divider sx={{ my: 1.5, borderColor: theme.chat.rowBorder }} />
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}
              >
                Group Settings
              </Typography>

              <Stack spacing={1} sx={{ mt: 1 }}>
                <Box
                  sx={{
                    p: 1.25,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderRadius: '4px',
                    border: `1px solid ${theme.chat.border}`,
                    backgroundColor: theme.chat.surface,
                  }}
                >
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.84rem' }}>
                      Admins-only chat
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Only admins can send messages
                    </Typography>
                  </Box>
                  <Switch
                    size="small"
                    checked={Boolean(room.adminsOnlyChat)}
                    disabled={busyAction === 'setting-adminsOnlyChat'}
                    onChange={(e) => handleToggleSetting('adminsOnlyChat', e.target.checked)}
                    inputProps={{ 'aria-label': 'Admins-only chat' }}
                  />
                </Box>

                {isOwner && !isGeneral && (
                  <Box
                    sx={{
                      p: 1.25,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderRadius: '4px',
                      border: `1px solid ${theme.chat.border}`,
                      backgroundColor: theme.chat.surface,
                    }}
                  >
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.84rem' }}>
                        Private group
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Approval required to join
                      </Typography>
                    </Box>
                    <Switch
                      size="small"
                      checked={Boolean(room.isPrivate)}
                      disabled={busyAction === 'setting-isPrivate'}
                      onChange={(e) => handleToggleSetting('isPrivate', e.target.checked)}
                      inputProps={{ 'aria-label': 'Private group' }}
                    />
                  </Box>
                )}
              </Stack>

              {/* Add Member Live Search */}
              <Box sx={{ mt: 2 }}>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}
                >
                  Add Member
                </Typography>

                <TextField
                  fullWidth
                  size="small"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search username or email..."
                  sx={{ mt: 1, mb: 1 }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchRoundedIcon
                          fontSize="small"
                          sx={{ color: theme.chat.textSecondary }}
                        />
                      </InputAdornment>
                    ),
                    sx: { borderRadius: '4px', fontSize: '0.82rem' },
                  }}
                />

                {searchingUsers ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 1.25 }}>
                    <CircularProgress size={16} color="primary" />
                  </Box>
                ) : searchResults.length === 0 ? (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', py: 0.5 }}>
                    {memberSearch.trim()
                      ? 'No matching users available to add.'
                      : 'All verified users are already members.'}
                  </Typography>
                ) : (
                  <Stack spacing={0.75} sx={{ maxHeight: 200, overflowY: 'auto' }}>
                    {searchResults.map((candidate) => {
                      const isAdding = busyAction === `add-${candidate.id}`;
                      return (
                        <Box
                          key={candidate.id}
                          sx={{
                            p: 0.85,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                            borderRadius: '4px',
                            border: `1px solid ${theme.chat.border}`,
                            backgroundColor: theme.chat.surface,
                          }}
                        >
                          <Stack
                            direction="row"
                            spacing={0.85}
                            alignItems="center"
                            sx={{ minWidth: 0, flex: 1 }}
                          >
                            <Avatar
                              variant="rounded"
                              sx={{
                                width: 26,
                                height: 26,
                                borderRadius: '4px',
                                fontSize: '0.66rem',
                                fontWeight: 700,
                                backgroundColor: getAvatarColor(candidate.username, mode),
                                color: theme.chat.avatarText,
                              }}
                            >
                              {getInitials(candidate.username)}
                            </Avatar>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body2" noWrap sx={{ fontWeight: 600, fontSize: '0.8rem' }}>
                                {candidate.username}
                              </Typography>
                              <FormControlLabel
                                sx={{ m: 0, mt: -0.25 }}
                                control={
                                  <Checkbox
                                    size="small"
                                    checked={Boolean(makeAdminMap[candidate.id])}
                                    onChange={(e) =>
                                      setMakeAdminMap((prev) => ({
                                        ...prev,
                                        [candidate.id]: e.target.checked,
                                      }))
                                    }
                                    sx={{ p: 0.25, mr: 0.4 }}
                                  />
                                }
                                label={
                                  <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                                    Admin
                                  </Typography>
                                }
                              />
                            </Box>
                          </Stack>

                          <Button
                            size="small"
                            variant="contained"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleAddMember(candidate)}
                            startIcon={
                              isAdding ? (
                                <CircularProgress size={12} color="inherit" />
                              ) : (
                                <PersonAddAltOutlinedIcon sx={{ fontSize: '14px !important' }} />
                              )
                            }
                            sx={{
                              minWidth: 0,
                              px: 1.1,
                              py: 0.35,
                              fontSize: '0.74rem',
                              borderRadius: '4px',
                              flexShrink: 0,
                            }}
                          >
                            Add
                          </Button>
                        </Box>
                      );
                    })}
                  </Stack>
                )}
              </Box>

              {/* Pending Join Requests */}
              <Box sx={{ mt: 2 }}>
                <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 1 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}
                  >
                    Join Requests
                  </Typography>
                  {requests.length > 0 && (
                    <Chip
                      size="small"
                      label={requests.length}
                      sx={{
                        height: 18,
                        borderRadius: '4px',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        backgroundColor: theme.chat.accentSoft,
                        color: theme.chat.accent,
                      }}
                    />
                  )}
                </Stack>

                {loadingRequests ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 1.5 }}>
                    <CircularProgress size={18} color="primary" />
                  </Box>
                ) : requests.length === 0 ? (
                  <Typography variant="caption" color="text.secondary">
                    No pending join requests.
                  </Typography>
                ) : (
                  <Stack spacing={0.75}>
                    {requests.map((item) => {
                      const reqUser = item.user || item;
                      const reqUserId = getId(reqUser);
                      const reqName = getUsername(reqUser);
                      return (
                        <Box
                          key={reqUserId}
                          sx={{
                            p: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                            borderRadius: '4px',
                            border: `1px solid ${theme.chat.border}`,
                            backgroundColor: theme.chat.surface,
                          }}
                        >
                          <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                            <Avatar
                              variant="rounded"
                              sx={{
                                width: 28,
                                height: 28,
                                borderRadius: '4px',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                backgroundColor: getAvatarColor(reqName, mode),
                                color: theme.chat.avatarText,
                              }}
                            >
                              {getInitials(reqName)}
                            </Avatar>
                            <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                              {reqName}
                            </Typography>
                          </Stack>

                          <Stack direction="row" spacing={0.5}>
                            <Tooltip title="Approve">
                              <IconButton
                                size="small"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleResolveRequest(reqUser, 'approve')}
                                aria-label={`Approve ${reqName}`}
                                sx={{
                                  borderRadius: '4px',
                                  color: theme.chat.accent,
                                  border: `1px solid ${theme.chat.accentBorder}`,
                                  '&:hover': { backgroundColor: theme.chat.accentSoft },
                                }}
                              >
                                <CheckRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Reject">
                              <IconButton
                                size="small"
                                disabled={Boolean(busyAction)}
                                onClick={() => handleResolveRequest(reqUser, 'reject')}
                                aria-label={`Reject ${reqName}`}
                                sx={{
                                  borderRadius: '4px',
                                  color: theme.chat.danger,
                                  border: `1px solid ${theme.chat.border}`,
                                  '&:hover': { backgroundColor: theme.chat.dangerSoft },
                                }}
                              >
                                <CloseRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        </Box>
                      );
                    })}
                  </Stack>
                )}
              </Box>
            </>
          )}

          {/* Members List */}
          <Divider sx={{ my: 2, borderColor: theme.chat.rowBorder }} />
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}
          >
            Members ({members.length})
          </Typography>

          <Stack spacing={0.75} sx={{ mt: 1 }}>
            {members.map((member) => {
              const isSelf = currentUserId && member.id === String(currentUserId);
              const canPromote = isAdmin && !member.isMemberOwner && !member.isMemberAdmin;
              const canDemote = isOwner && !member.isMemberOwner && member.isMemberAdmin;
              const canRemove =
                !isSelf &&
                !member.isMemberOwner &&
                (isOwner || (isAdmin && !member.isMemberAdmin));

              return (
                <Box
                  key={member.id}
                  sx={{
                    p: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                    borderRadius: '4px',
                    border: `1px solid ${theme.chat.rowBorder}`,
                    backgroundColor: theme.chat.surface,
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
                    <Badge
                      overlap="rectangular"
                      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                      variant="dot"
                      invisible={!member.isOnline}
                      sx={{
                        flexShrink: 0,
                        '& .MuiBadge-badge': {
                          backgroundColor: theme.chat.online,
                          boxShadow: `0 0 0 2px ${theme.chat.surface}`,
                          width: 8,
                          height: 8,
                          borderRadius: '2px',
                        },
                      }}
                    >
                      <Avatar
                        variant="rounded"
                        sx={{
                          width: 32,
                          height: 32,
                          borderRadius: '4px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          backgroundColor: getAvatarColor(member.username, mode),
                          color: theme.chat.avatarText,
                        }}
                      >
                        {getInitials(member.username)}
                      </Avatar>
                    </Badge>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <Typography variant="body2" noWrap sx={{ fontWeight: 600, fontSize: '0.84rem' }}>
                          {member.username}
                          {isSelf ? ' (you)' : ''}
                        </Typography>
                      </Stack>
                      {member.bio && (
                        <Typography
                          variant="caption"
                          noWrap
                          color="text.secondary"
                          sx={{ display: 'block', fontSize: '0.7rem', lineHeight: 1.25 }}
                        >
                          {member.bio}
                        </Typography>
                      )}
                      <Stack direction="row" spacing={0.5} sx={{ mt: 0.2 }}>
                        {member.isMemberOwner ? (
                          <Chip
                            size="small"
                            label="Owner"
                            sx={{
                              height: 18,
                              borderRadius: '4px',
                              fontSize: '0.64rem',
                              fontWeight: 700,
                              backgroundColor: theme.chat.accentSoft,
                              color: theme.chat.accent,
                            }}
                          />
                        ) : member.isMemberAdmin ? (
                          <Chip
                            size="small"
                            label="Admin"
                            sx={{
                              height: 18,
                              borderRadius: '4px',
                              fontSize: '0.64rem',
                              fontWeight: 700,
                              backgroundColor: theme.chat.neutralSoft,
                              color: theme.chat.info,
                            }}
                          />
                        ) : (
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.68rem' }}>
                            Member
                          </Typography>
                        )}
                      </Stack>
                    </Box>
                  </Stack>

                  {(canPromote || canDemote || canRemove) && (
                    <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0 }}>
                      {canPromote && (
                        <Tooltip title="Make Admin">
                          <IconButton
                            size="small"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRoleChange(member.id, 'admin')}
                            aria-label={`Make ${member.username} admin`}
                            sx={{ color: theme.chat.info }}
                          >
                            <AdminPanelSettingsOutlinedIcon sx={{ fontSize: 18 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                      {canDemote && (
                        <Tooltip title="Remove Admin">
                          <IconButton
                            size="small"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRoleChange(member.id, 'member')}
                            aria-label={`Remove admin role from ${member.username}`}
                            sx={{ color: theme.chat.warning }}
                          >
                            <RemoveModeratorOutlinedIcon sx={{ fontSize: 18 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                      {canRemove && (
                        <Tooltip title="Remove from group">
                          <IconButton
                            size="small"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRemoveMember(member)}
                            aria-label={`Remove ${member.username} from group`}
                            sx={{ color: theme.chat.danger }}
                          >
                            <PersonRemoveOutlinedIcon sx={{ fontSize: 18 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Stack>
                  )}
                </Box>
              );
            })}
          </Stack>
        </Box>

        {/* Footer actions: Clear Chat / Leave / Delete Group */}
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
            <Stack direction="row" spacing={1}>
              <Button
                fullWidth
                size="small"
                variant="outlined"
                color="inherit"
                disabled={Boolean(busyAction)}
                startIcon={<CleaningServicesOutlinedIcon fontSize="small" />}
                onClick={() => handleClearChatClick('me')}
                sx={{
                  borderRadius: '4px',
                  borderColor: theme.chat.border,
                  color: theme.chat.textSecondary,
                }}
              >
                Clear for me
              </Button>
              {isAdmin && (
                <Button
                  fullWidth
                  size="small"
                  variant="outlined"
                  color="warning"
                  disabled={Boolean(busyAction)}
                  onClick={() => setConfirmClearEveryoneOpen(true)}
                  sx={{ borderRadius: '4px' }}
                >
                  Clear all
                </Button>
              )}
            </Stack>
          )}

          {!isGeneral && (
            <>
              <Button
                fullWidth
                variant="outlined"
                color="error"
                disabled={Boolean(busyAction)}
                startIcon={<ExitToAppRoundedIcon fontSize="small" />}
                onClick={handleLeaveGroup}
                sx={{ borderRadius: '4px' }}
              >
                {busyAction === 'leave' ? 'Leaving...' : 'Leave Group'}
              </Button>

              {isOwner && (
                <Button
                  fullWidth
                  variant="contained"
                  color="error"
                  disabled={Boolean(busyAction)}
                  startIcon={<DeleteOutlineRoundedIcon fontSize="small" />}
                  onClick={() => setConfirmDeleteOpen(true)}
                  sx={{ borderRadius: '4px' }}
                >
                  Delete Group
                </Button>
              )}
            </>
          )}
        </Box>
      </Drawer>

      {/* Confirm Clear Chat for Everyone Dialog */}
      <Dialog
        open={confirmClearEveryoneOpen}
        onClose={
          busyAction === 'clear-everyone'
            ? undefined
            : () => setConfirmClearEveryoneOpen(false)
        }
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ borderBottom: `1px solid ${theme.chat.border}` }}>
          Clear chat for everyone?
        </DialogTitle>
        <DialogContent sx={{ pt: '16px !important' }}>
          <Typography variant="body2" color="text.secondary">
            This will clear all messages in &ldquo;{room.name}&rdquo; for every
            member and post a notice in the group.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: `1px solid ${theme.chat.border}` }}>
          <Button
            onClick={() => setConfirmClearEveryoneOpen(false)}
            disabled={busyAction === 'clear-everyone'}
            color="inherit"
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="warning"
            disabled={busyAction === 'clear-everyone'}
            onClick={() => handleClearChatClick('everyone')}
          >
            {busyAction === 'clear-everyone' ? 'Clearing...' : 'Clear for everyone'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Confirm Delete Group Dialog */}
      <Dialog
        open={confirmDeleteOpen}
        onClose={busyAction === 'delete' ? undefined : () => setConfirmDeleteOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ borderBottom: `1px solid ${theme.chat.border}` }}>
          Delete &ldquo;{room.name}&rdquo;?
        </DialogTitle>
        <DialogContent sx={{ pt: '16px !important' }}>
          <Typography variant="body2" color="text.secondary">
            This will permanently delete the group and all of its messages for everyone.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: `1px solid ${theme.chat.border}` }}>
          <Button
            onClick={() => setConfirmDeleteOpen(false)}
            disabled={busyAction === 'delete'}
            color="inherit"
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={busyAction === 'delete'}
            onClick={handleDeleteGroup}
            startIcon={
              busyAction === 'delete' ? (
                <CircularProgress size={16} color="inherit" />
              ) : null
            }
          >
            {busyAction === 'delete' ? 'Deleting...' : 'Delete permanently'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export default GroupInfoDrawer;
