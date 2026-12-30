import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined';
import apiClient, { getApiErrorMessage } from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import { getAvatarColor, getInitials } from '../theme/theme';
import {
  isSoundEnabled,
  playMessageSound,
  setSoundEnabled,
} from '../utils/sounds';

function AccountSettingsDialog({ open, onClose, onFeedback, onUserUnblocked }) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const { user, updateProfile, updatePassword, updatePrivacy } = useAuth();

  const [tab, setTab] = useState(0); // 0 = Profile, 1 = Password, 2 = Blocked
  const [submitting, setSubmitting] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Profile fields
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');

  // Password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  // Blocked users state
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);
  const [unblockingId, setUnblockingId] = useState('');
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const loadBlockedUsers = useCallback(async () => {
    setLoadingBlocked(true);
    setError('');
    try {
      const data = await apiClient.get('/users/blocked');
      const payload = data?.data || data;
      const list = Array.isArray(payload?.blockedUsers)
        ? payload.blockedUsers
        : Array.isArray(payload)
        ? payload
        : [];
      setBlockedUsers(list);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load blocked accounts.'));
    } finally {
      setLoadingBlocked(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setTab(0);
      setError('');
      setSuccess('');
      setSubmitting(false);
      setUsername(user?.username || '');
      setBio(user?.bio || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
    }
  }, [open, user]);

  useEffect(() => {
    if (open && tab === 2) {
      loadBlockedUsers();
    }
  }, [open, tab, loadBlockedUsers]);

  const handleSoundToggle = (event) => {
    const next = setSoundEnabled(event.target.checked);
    setSoundOn(next);
  };

  const handleNotificationToggle = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'default') {
      try {
        const result = await Notification.requestPermission();
        setNotifPermission(result);
        if (result === 'granted' && onFeedback) {
          onFeedback('Desktop notifications enabled.', 'success');
        }
      } catch {
        // Ignore permission errors
      }
    }
  };

  const handleTabChange = (_event, nextTab) => {
    setTab(nextTab);
    setError('');
    setSuccess('');
  };

  const handlePrivacyToggle = async (event) => {
    const nextValue = event.target.checked;
    setPrivacyBusy(true);
    setError('');
    setSuccess('');
    try {
      const data = await updatePrivacy(nextValue);
      const message =
        data?.message ||
        (nextValue
          ? 'Your account is now private.'
          : 'Your account is now public.');
      setSuccess(message);
      if (onFeedback) onFeedback(message, 'success');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update account privacy.'));
    } finally {
      setPrivacyBusy(false);
    }
  };

  const handleUnblock = async (blockedUser) => {
    const userId = String(blockedUser._id || blockedUser.id || '');
    if (!userId || unblockingId) return;
    setUnblockingId(userId);
    setError('');
    setSuccess('');
    try {
      await apiClient.delete(`/users/${encodeURIComponent(userId)}/block`);
      setBlockedUsers((prev) =>
        prev.filter((item) => String(item._id || item.id) !== userId)
      );
      const msg = `Unblocked ${blockedUser.username || 'user'}.`;
      setSuccess(msg);
      if (onUserUnblocked) onUserUnblocked(userId);
      if (onFeedback) onFeedback(msg, 'success');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not unblock user.'));
    } finally {
      setUnblockingId('');
    }
  };

  const handleProfileSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const trimmedUsername = username.trim();
    const trimmedBio = bio.trim();

    if (trimmedUsername.length < 2 || trimmedUsername.length > 30) {
      setError('Username must be between 2 and 30 characters.');
      return;
    }
    if (trimmedBio.length > 160) {
      setError('Bio must be 160 characters or fewer.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await updateProfile({
        username: trimmedUsername,
        bio: trimmedBio,
      });
      const message = data?.message || 'Profile updated successfully.';
      setSuccess(message);
      if (onFeedback) onFeedback(message, 'success');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update profile.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!currentPassword) {
      setError('Enter your current password.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await updatePassword({
        currentPassword,
        newPassword,
      });
      const message = data?.message || 'Password updated successfully.';
      setSuccess(message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      if (onFeedback) onFeedback(message, 'success');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={submitting ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby="account-settings-title"
    >
      <DialogTitle
        id="account-settings-title"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pb: 1.25,
          borderBottom: `1px solid ${theme.chat.border}`,
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center">
          <SettingsOutlinedIcon sx={{ color: theme.chat.accent, fontSize: 20 }} />
          <Typography variant="h6" component="span" sx={{ fontSize: '1.05rem' }}>
            Account Settings
          </Typography>
        </Stack>
        <IconButton
          onClick={onClose}
          disabled={submitting}
          size="small"
          aria-label="Close settings dialog"
          sx={{ color: theme.chat.textSecondary }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </DialogTitle>

      <Box sx={{ borderBottom: `1px solid ${theme.chat.border}` }}>
        <Tabs
          value={tab}
          onChange={handleTabChange}
          variant="fullWidth"
          aria-label="Account settings tabs"
          sx={{
            minHeight: 42,
            '& .MuiTab-root': {
              minHeight: 42,
              fontSize: '0.8rem',
              fontWeight: 600,
              color: theme.chat.textSecondary,
              borderRadius: 0,
              px: 1,
            },
            '& .Mui-selected': {
              color: `${theme.chat.accent} !important`,
            },
            '& .MuiTabs-indicator': {
              backgroundColor: theme.chat.accent,
              height: 2,
            },
          }}
        >
          <Tab label="Profile" id="settings-tab-profile" />
          <Tab label="Password" id="settings-tab-password" />
          <Tab label="Blocked" id="settings-tab-blocked" />
        </Tabs>
      </Box>

      {tab === 0 && (
        <form onSubmit={handleProfileSubmit} noValidate>
          <DialogContent sx={{ pt: '20px !important' }}>
            <Stack spacing={2}>
              {error && (
                <Alert severity="error" variant="outlined">
                  {error}
                </Alert>
              )}
              {success && (
                <Alert severity="success" variant="outlined">
                  {success}
                </Alert>
              )}

              <TextField
                fullWidth
                required
                label="Username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError('');
                  if (success) setSuccess('');
                }}
                inputProps={{ maxLength: 30 }}
                disabled={submitting}
              />

              <TextField
                fullWidth
                label="Email"
                value={user?.email || ''}
                disabled
                helperText={
                  user?.isEmailVerified ? 'Verified email address' : 'Account email'
                }
              />

              <TextField
                fullWidth
                multiline
                minRows={2}
                maxRows={4}
                label="Bio"
                placeholder="Tell others a bit about yourself"
                value={bio}
                onChange={(e) => {
                  setBio(e.target.value);
                  if (error) setError('');
                  if (success) setSuccess('');
                }}
                inputProps={{ maxLength: 160 }}
                helperText={`${bio.trim().length}/160 characters`}
                disabled={submitting}
              />

              <Box
                sx={{
                  p: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 2,
                  borderRadius: '4px',
                  border: `1px solid ${theme.chat.border}`,
                  backgroundColor: theme.chat.surface,
                }}
              >
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    Private Account
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Require approval before people can DM you
                  </Typography>
                </Box>
                <Switch
                  checked={Boolean(user?.isPrivateAccount)}
                  disabled={privacyBusy}
                  onChange={handlePrivacyToggle}
                  color="primary"
                  inputProps={{ 'aria-label': 'Private account' }}
                />
              </Box>

              <Box
                sx={{
                  p: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 2,
                  borderRadius: '4px',
                  border: `1px solid ${theme.chat.border}`,
                  backgroundColor: theme.chat.surface,
                }}
              >
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    Notification &amp; Call Sounds
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Chimes for messages, requests, and ringtones
                  </Typography>
                </Box>
                <Stack direction="row" spacing={0.5} alignItems="center">
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<VolumeUpOutlinedIcon sx={{ fontSize: '15px !important' }} />}
                    onClick={() => playMessageSound({ force: true })}
                    sx={{
                      px: 1,
                      py: 0.25,
                      fontSize: '0.7rem',
                      minWidth: 0,
                      borderRadius: '4px',
                    }}
                  >
                    Test
                  </Button>
                  <Switch
                    checked={soundOn}
                    onChange={handleSoundToggle}
                    color="primary"
                    inputProps={{ 'aria-label': 'Notification and call sounds' }}
                  />
                </Stack>
              </Box>

              {notifPermission !== 'unsupported' && (
                <Box
                  sx={{
                    p: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                    borderRadius: '4px',
                    border: `1px solid ${theme.chat.border}`,
                    backgroundColor: theme.chat.surface,
                  }}
                >
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      Desktop Notifications
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Status: {notifPermission}
                    </Typography>
                  </Box>
                  {notifPermission === 'default' ? (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={handleNotificationToggle}
                      sx={{ borderRadius: '4px', fontSize: '0.74rem' }}
                    >
                      Enable
                    </Button>
                  ) : (
                    <Switch
                      checked={notifPermission === 'granted'}
                      disabled
                      color="primary"
                      inputProps={{ 'aria-label': 'Desktop notifications' }}
                    />
                  )}
                </Box>
              )}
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
              Close
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={submitting}
              startIcon={
                submitting ? <CircularProgress size={16} color="inherit" /> : null
              }
            >
              {submitting ? 'Saving...' : 'Save profile'}
            </Button>
          </DialogActions>
        </form>
      )}

      {tab === 1 && (
        <form onSubmit={handlePasswordSubmit} noValidate>
          <DialogContent sx={{ pt: '20px !important' }}>
            <Stack spacing={2}>
              {error && (
                <Alert severity="error" variant="outlined">
                  {error}
                </Alert>
              )}
              {success && (
                <Alert severity="success" variant="outlined">
                  {success}
                </Alert>
              )}

              <TextField
                fullWidth
                required
                type={showCurrent ? 'text' : 'password'}
                label="Current Password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (error) setError('');
                  if (success) setSuccess('');
                }}
                disabled={submitting}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={() => setShowCurrent((prev) => !prev)}
                        aria-label={
                          showCurrent ? 'Hide current password' : 'Show current password'
                        }
                        edge="end"
                        sx={{ color: theme.chat.textSecondary }}
                      >
                        {showCurrent ? (
                          <VisibilityOffOutlinedIcon fontSize="small" />
                        ) : (
                          <VisibilityOutlinedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />

              <TextField
                fullWidth
                required
                type={showNew ? 'text' : 'password'}
                label="New Password"
                placeholder="Minimum 6 characters"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError('');
                  if (success) setSuccess('');
                }}
                disabled={submitting}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={() => setShowNew((prev) => !prev)}
                        aria-label={
                          showNew ? 'Hide new password' : 'Show new password'
                        }
                        edge="end"
                        sx={{ color: theme.chat.textSecondary }}
                      >
                        {showNew ? (
                          <VisibilityOffOutlinedIcon fontSize="small" />
                        ) : (
                          <VisibilityOutlinedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />

              <TextField
                fullWidth
                required
                type={showNew ? 'text' : 'password'}
                label="Confirm New Password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                  if (success) setSuccess('');
                }}
                disabled={submitting}
              />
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
              Close
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={submitting}
              startIcon={
                submitting ? <CircularProgress size={16} color="inherit" /> : null
              }
            >
              {submitting ? 'Updating...' : 'Update password'}
            </Button>
          </DialogActions>
        </form>
      )}

      {tab === 2 && (
        <>
          <DialogContent sx={{ pt: '16px !important', minHeight: 180 }}>
            <Stack spacing={1.5}>
              {error && (
                <Alert severity="error" variant="outlined">
                  {error}
                </Alert>
              )}
              {success && (
                <Alert severity="success" variant="outlined">
                  {success}
                </Alert>
              )}

              {loadingBlocked ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                  <CircularProgress size={22} color="primary" />
                </Box>
              ) : blockedUsers.length === 0 ? (
                <Box sx={{ py: 4, textAlign: 'center' }}>
                  <BlockOutlinedIcon
                    sx={{ fontSize: 30, color: theme.chat.textSecondary, mb: 1 }}
                  />
                  <Typography variant="body2" color="text.secondary">
                    You have not blocked anyone.
                  </Typography>
                </Box>
              ) : (
                blockedUsers.map((blocked) => {
                  const id = String(blocked._id || blocked.id || '');
                  const name = blocked.username || blocked.email || 'User';
                  const isBusy = unblockingId === id;
                  return (
                    <Box
                      key={id}
                      sx={{
                        p: 1.25,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                        borderRadius: '4px',
                        border: `1px solid ${theme.chat.border}`,
                        backgroundColor: theme.chat.surface,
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
                            backgroundColor: getAvatarColor(name, mode),
                            color: theme.chat.avatarText,
                          }}
                        >
                          {getInitials(name)}
                        </Avatar>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
                            {name}
                          </Typography>
                          {blocked.email && (
                            <Typography variant="caption" noWrap color="text.secondary">
                              {blocked.email}
                            </Typography>
                          )}
                        </Box>
                      </Stack>

                      <Button
                        size="small"
                        variant="outlined"
                        disabled={isBusy}
                        onClick={() => handleUnblock(blocked)}
                        sx={{ flexShrink: 0, borderRadius: '4px' }}
                      >
                        {isBusy ? 'Unblocking...' : 'Unblock'}
                      </Button>
                    </Box>
                  );
                })
              )}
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
              color="inherit"
              sx={{ color: theme.chat.textSecondary }}
            >
              Close
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

export default AccountSettingsDialog;
