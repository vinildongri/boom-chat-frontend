import React, { useEffect, useRef } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  IconButton,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CallEndRoundedIcon from '@mui/icons-material/CallEndRounded';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import MicOffRoundedIcon from '@mui/icons-material/MicOffRounded';
import MicRoundedIcon from '@mui/icons-material/MicRounded';
import PresentToAllRoundedIcon from '@mui/icons-material/PresentToAllRounded';
import StopScreenShareRoundedIcon from '@mui/icons-material/StopScreenShareRounded';
import VideocamOffRoundedIcon from '@mui/icons-material/VideocamOffRounded';
import VideocamRoundedIcon from '@mui/icons-material/VideocamRounded';
import { useAuth } from '../context/AuthContext';
import { useCall } from '../context/CallContext';
import { getAvatarColor, getInitials } from '../theme/theme';

function formatDuration(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getParticipantId(p) {
  if (!p) return '';
  if (typeof p === 'string') return p;
  return String(p.userId || p._id || p.id || '');
}

function getParticipantName(p) {
  if (!p || typeof p === 'string') return 'Participant';
  return p.username || p.name || p.email || 'Participant';
}

function VideoElement({ stream, muted = false, mirror = false, fit = 'cover' }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream || null;
    }
  }, [stream]);

  return (
    <Box
      component="video"
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      sx={{
        width: '100%',
        height: '100%',
        objectFit: fit,
        transform: mirror ? 'scaleX(-1)' : 'none',
        display: 'block',
      }}
    />
  );
}

function ParticipantTile({
  name,
  stream,
  isSelf = false,
  isMuted = false,
  isVideoOff = true,
  isScreenSharing = false,
  compact = false,
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const hasVideoTrack = Boolean(
    stream && stream.getVideoTracks().some((t) => t.readyState === 'live')
  );
  const showVideo = hasVideoTrack && (!isVideoOff || isScreenSharing);

  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: compact ? 110 : 180,
        borderRadius: '6px',
        overflow: 'hidden',
        backgroundColor: isScreenSharing ? '#000000' : theme.chat.surface,
        border: `1px solid ${isScreenSharing ? theme.chat.accent : theme.chat.border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {showVideo ? (
        <VideoElement
          stream={stream}
          muted={isSelf}
          mirror={isSelf && !isScreenSharing}
          fit={isScreenSharing ? 'contain' : 'cover'}
        />
      ) : (
        <>
          {/* Still mount muted audio/video element for remote audio playback */}
          {!isSelf && stream && (
            <Box sx={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
              <VideoElement stream={stream} muted={false} />
            </Box>
          )}
          <Stack spacing={1} alignItems="center">
            <Avatar
              variant="rounded"
              sx={{
                width: compact ? 44 : 72,
                height: compact ? 44 : 72,
                borderRadius: '6px',
                fontSize: compact ? '0.95rem' : '1.4rem',
                fontWeight: 700,
                backgroundColor: getAvatarColor(name, mode),
                color: theme.chat.avatarText,
              }}
            >
              {getInitials(name)}
            </Avatar>
          </Stack>
        </>
      )}

      {/* Top Presenting badge */}
      {isScreenSharing && (
        <Chip
          size="small"
          icon={<PresentToAllRoundedIcon sx={{ fontSize: '13px !important' }} />}
          label="Presenting"
          sx={{
            position: 'absolute',
            top: 8,
            left: 8,
            height: 22,
            borderRadius: '4px',
            fontSize: '0.68rem',
            fontWeight: 700,
            backgroundColor: theme.chat.accent,
            color: theme.chat.accentContrast,
          }}
        />
      )}

      {/* Bottom name & mute pill */}
      <Box
        sx={{
          position: 'absolute',
          left: 8,
          bottom: 8,
          px: 1,
          py: 0.35,
          borderRadius: '4px',
          backgroundColor: theme.chat.panel,
          border: `1px solid ${theme.chat.border}`,
          display: 'flex',
          alignItems: 'center',
          gap: 0.6,
          maxWidth: 'calc(100% - 16px)',
        }}
      >
        {isMuted && (
          <MicOffRoundedIcon sx={{ fontSize: 13, color: theme.chat.danger }} />
        )}
        <Typography variant="caption" noWrap sx={{ fontWeight: 600, fontSize: '0.72rem' }}>
          {isSelf ? `${name} (You)` : name}
        </Typography>
      </Box>
    </Box>
  );
}

function CallModal() {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const { user } = useAuth();
  const {
    incomingCall,
    activeCall,
    callPhase,
    localStream,
    remoteStreams,
    peerMediaState,
    isMuted,
    isVideoOff,
    isScreenSharing,
    screenStream,
    callDurationSeconds,
    callNotice,
    clearCallNotice,
    acceptIncomingCall,
    declineIncomingCall,
    leaveCall,
    toggleMute,
    toggleVideo,
    toggleScreenShare,
  } = useCall();

  const currentUserId = user?.id ? String(user.id) : '';
  const selfName = user?.username || 'You';

  const participants = Array.isArray(activeCall?.participants)
    ? activeCall.participants
    : [];
  const remoteParticipants = participants.filter(
    (p) => getParticipantId(p) !== currentUserId
  );

  // Include any remote streams whose participant entry hasn't arrived yet
  const remoteIds = new Set(remoteParticipants.map((p) => getParticipantId(p)));
  Object.keys(remoteStreams).forEach((id) => {
    if (id !== currentUserId && !remoteIds.has(id)) {
      remoteParticipants.push({ userId: id, username: 'Participant' });
    }
  });

  const isOneToOneLayout = remoteParticipants.length <= 1;
  const gridCols =
    remoteParticipants.length + 1 <= 2
      ? 'repeat(1, 1fr)'
      : remoteParticipants.length + 1 <= 4
      ? 'repeat(2, 1fr)'
      : 'repeat(3, 1fr)';

  const isVideoCall = activeCall?.callType === 'video';
  const showTimer = remoteParticipants.length >= 1 && callDurationSeconds > 0;

  return (
    <>
      {/* Incoming Call Modal */}
      <Dialog
        open={Boolean(incomingCall && !activeCall)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="incoming-call-title"
      >
        <DialogContent sx={{ p: 3, textAlign: 'center' }}>
          <Stack spacing={2} alignItems="center">
            <Avatar
              variant="rounded"
              sx={{
                width: 68,
                height: 68,
                borderRadius: '6px',
                fontSize: '1.35rem',
                fontWeight: 700,
                backgroundColor: getAvatarColor(
                  incomingCall?.caller?.username || incomingCall?.roomName,
                  mode
                ),
                color: theme.chat.avatarText,
              }}
            >
              {getInitials(incomingCall?.caller?.username || incomingCall?.roomName)}
            </Avatar>

            <Box>
              <Typography id="incoming-call-title" variant="h6" sx={{ fontWeight: 700 }}>
                {incomingCall?.caller?.username || 'Someone'}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                {incomingCall?.isDirect
                  ? `Incoming ${incomingCall?.callType || 'audio'} call`
                  : `Incoming ${incomingCall?.callType || 'audio'} call in ${
                      incomingCall?.roomName || 'group'
                    }`}
              </Typography>
            </Box>

            <Chip
              size="small"
              icon={
                incomingCall?.callType === 'video' ? (
                  <VideocamRoundedIcon sx={{ fontSize: '14px !important' }} />
                ) : (
                  <CallRoundedIcon sx={{ fontSize: '14px !important' }} />
                )
              }
              label={incomingCall?.callType === 'video' ? 'Video Call' : 'Audio Call'}
              sx={{
                borderRadius: '4px',
                fontWeight: 600,
                backgroundColor: theme.chat.accentSoft,
                color: theme.chat.accent,
                border: `1px solid ${theme.chat.accentBorder}`,
              }}
            />

            <Stack direction="row" spacing={2} sx={{ pt: 1, width: '100%' }}>
              <Button
                fullWidth
                variant="contained"
                color="error"
                startIcon={<CallEndRoundedIcon />}
                onClick={declineIncomingCall}
                sx={{ borderRadius: '4px', py: 1.1 }}
              >
                Decline
              </Button>
              <Button
                fullWidth
                variant="contained"
                color="primary"
                startIcon={
                  incomingCall?.callType === 'video' ? (
                    <VideocamRoundedIcon />
                  ) : (
                    <CallRoundedIcon />
                  )
                }
                onClick={acceptIncomingCall}
                sx={{ borderRadius: '4px', py: 1.1 }}
              >
                Accept
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
      </Dialog>

      {/* Active Call Full Overlay */}
      <Dialog
        open={Boolean(activeCall)}
        fullScreen
        aria-label="Active call overlay"
        PaperProps={{
          sx: {
            backgroundColor: theme.chat.canvas,
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 0,
          },
        }}
      >
        {/* Top bar */}
        <Box
          sx={{
            height: 60,
            px: 2.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: theme.chat.panel,
            borderBottom: `1px solid ${theme.chat.border}`,
            flexShrink: 0,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center">
            {isVideoCall ? (
              <VideocamRoundedIcon sx={{ color: theme.chat.accent }} />
            ) : (
              <CallRoundedIcon sx={{ color: theme.chat.accent }} />
            )}
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                {activeCall?.roomName || (activeCall?.isDirect ? 'Direct Call' : 'Group Call')}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {showTimer
                  ? formatDuration(callDurationSeconds)
                  : callPhase === 'connecting'
                  ? 'Connecting...'
                  : 'Calling...'}
                {` · ${remoteParticipants.length + 1} participant${
                  remoteParticipants.length === 0 ? '' : 's'
                }`}
              </Typography>
            </Box>
          </Stack>

          <Chip
            size="small"
            label={isVideoCall ? 'Video' : 'Audio'}
            sx={{
              borderRadius: '4px',
              fontWeight: 600,
              backgroundColor: theme.chat.accentSoft,
              color: theme.chat.accent,
              border: `1px solid ${theme.chat.accentBorder}`,
            }}
          />
        </Box>

        {/* Active screen sharing banner */}
        {isScreenSharing && (
          <Box
            sx={{
              px: 2.5,
              py: 0.9,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1.5,
              backgroundColor: theme.chat.accentSoft,
              borderBottom: `1px solid ${theme.chat.accentBorder}`,
              flexShrink: 0,
            }}
          >
            <PresentToAllRoundedIcon fontSize="small" sx={{ color: theme.chat.accent }} />
            <Typography
              variant="body2"
              sx={{ fontWeight: 600, fontSize: '0.86rem', color: theme.chat.textPrimary }}
            >
              You are sharing your screen
            </Typography>
            <Button
              size="small"
              variant="contained"
              color="error"
              startIcon={<StopScreenShareRoundedIcon fontSize="small" />}
              onClick={toggleScreenShare}
              sx={{ borderRadius: '4px', py: 0.35, px: 1.5 }}
            >
              Stop
            </Button>
          </Box>
        )}

        {/* Responsive Participant Grid */}
        <Box
          sx={{
            flex: 1,
            p: { xs: 1.5, sm: 2.5 },
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isOneToOneLayout ? (
            <Box sx={{ width: '100%', height: '100%', position: 'relative' }}>
              {remoteParticipants.length === 1 ? (
                <ParticipantTile
                  name={getParticipantName(remoteParticipants[0])}
                  stream={remoteStreams[getParticipantId(remoteParticipants[0])]}
                  isMuted={Boolean(
                    peerMediaState[getParticipantId(remoteParticipants[0])]?.isMuted
                  )}
                  isVideoOff={
                    peerMediaState[getParticipantId(remoteParticipants[0])]?.isVideoOff ??
                    !isVideoCall
                  }
                  isScreenSharing={Boolean(
                    peerMediaState[getParticipantId(remoteParticipants[0])]?.isScreenSharing
                  )}
                />
              ) : (
                <Box
                  sx={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '6px',
                    border: `1px solid ${theme.chat.border}`,
                    backgroundColor: theme.chat.panel,
                    gap: 1.5,
                  }}
                >
                  <Typography variant="h6" sx={{ fontWeight: 600 }}>
                    Waiting for others to join...
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {activeCall?.roomName || 'Call room'}
                  </Typography>
                </Box>
              )}

              {/* PiP Local Preview */}
              <Box
                sx={{
                  position: 'absolute',
                  right: 16,
                  bottom: 16,
                  width: { xs: 120, sm: 200 },
                  height: { xs: 90, sm: 135 },
                  zIndex: 2,
                }}
              >
                <ParticipantTile
                  compact
                  isSelf
                  name={selfName}
                  stream={isScreenSharing && screenStream ? screenStream : localStream}
                  isMuted={isMuted}
                  isVideoOff={isVideoOff}
                  isScreenSharing={isScreenSharing}
                />
              </Box>
            </Box>
          ) : (
            <Box
              sx={{
                width: '100%',
                height: '100%',
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(1, 1fr)', sm: gridCols },
                gap: 1.5,
                overflowY: 'auto',
              }}
            >
              <ParticipantTile
                isSelf
                name={selfName}
                stream={isScreenSharing && screenStream ? screenStream : localStream}
                isMuted={isMuted}
                isVideoOff={isVideoOff}
                isScreenSharing={isScreenSharing}
              />
              {remoteParticipants.map((p) => {
                const pid = getParticipantId(p);
                const state = peerMediaState[pid] || {};
                return (
                  <ParticipantTile
                    key={pid}
                    name={getParticipantName(p)}
                    stream={remoteStreams[pid]}
                    isMuted={Boolean(state.isMuted)}
                    isVideoOff={state.isVideoOff ?? !isVideoCall}
                    isScreenSharing={Boolean(state.isScreenSharing)}
                  />
                );
              })}
            </Box>
          )}
        </Box>

        {/* Bottom Controls */}
        <Box
          sx={{
            py: 2,
            px: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            backgroundColor: theme.chat.panel,
            borderTop: `1px solid ${theme.chat.border}`,
            flexShrink: 0,
          }}
        >
          <Tooltip title={isMuted ? 'Unmute microphone' : 'Mute microphone'}>
            <IconButton
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              sx={{
                width: 48,
                height: 48,
                borderRadius: '4px',
                border: `1px solid ${isMuted ? theme.chat.danger : theme.chat.border}`,
                backgroundColor: isMuted ? theme.chat.dangerSoft : theme.chat.surface,
                color: isMuted ? theme.chat.danger : theme.chat.textPrimary,
              }}
            >
              {isMuted ? <MicOffRoundedIcon /> : <MicRoundedIcon />}
            </IconButton>
          </Tooltip>

          <Tooltip title={isVideoOff ? 'Turn camera on' : 'Turn camera off'}>
            <IconButton
              onClick={toggleVideo}
              aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
              sx={{
                width: 48,
                height: 48,
                borderRadius: '4px',
                border: `1px solid ${isVideoOff ? theme.chat.warning : theme.chat.border}`,
                backgroundColor: theme.chat.surface,
                color: isVideoOff ? theme.chat.warning : theme.chat.textPrimary,
              }}
            >
              {isVideoOff ? <VideocamOffRoundedIcon /> : <VideocamRoundedIcon />}
            </IconButton>
          </Tooltip>

          <Tooltip title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}>
            <IconButton
              onClick={toggleScreenShare}
              aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
              sx={{
                width: 48,
                height: 48,
                borderRadius: '4px',
                border: `1px solid ${
                  isScreenSharing ? theme.chat.accent : theme.chat.border
                }`,
                backgroundColor: isScreenSharing
                  ? theme.chat.accentSoft
                  : theme.chat.surface,
                color: isScreenSharing ? theme.chat.accent : theme.chat.textPrimary,
              }}
            >
              {isScreenSharing ? (
                <StopScreenShareRoundedIcon />
              ) : (
                <PresentToAllRoundedIcon />
              )}
            </IconButton>
          </Tooltip>

          <Tooltip title="Leave / End call">
            <IconButton
              onClick={leaveCall}
              aria-label="Leave call"
              sx={{
                width: 56,
                height: 48,
                borderRadius: '4px',
                backgroundColor: theme.chat.danger,
                color: theme.chat.panel,
                '&:hover': { opacity: 0.9, backgroundColor: theme.chat.danger },
              }}
            >
              <CallEndRoundedIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Dialog>

      {/* Call status notice snackbar */}
      <Snackbar
        open={Boolean(callNotice)}
        autoHideDuration={3500}
        onClose={clearCallNotice}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert
          severity={callNotice?.severity || 'info'}
          variant="filled"
          onClose={clearCallNotice}
          sx={{ borderRadius: '4px' }}
        >
          {callNotice?.message}
        </Alert>
      </Snackbar>
    </>
  );
}

export default CallModal;
