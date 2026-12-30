import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  CircularProgress,
  IconButton,
  InputBase,
  Popover,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import AttachFileRoundedIcon from '@mui/icons-material/AttachFileRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import InsertEmoticonOutlinedIcon from '@mui/icons-material/InsertEmoticonOutlined';
import MicRoundedIcon from '@mui/icons-material/MicRounded';
import ReplyRoundedIcon from '@mui/icons-material/ReplyRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';

const TYPING_IDLE_MS = 1800;

const QUICK_EMOJIS = [
  '😀', '😂', '😊', '😍', '😎', '🤔',
  '👍', '👎', '👏', '🙏', '🔥', '💯',
  '🎉', '🚀', '✨', '❤️', '😢', '😅',
];

function formatFileSize(bytes = 0) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRecordTime(totalSeconds = 0) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function pickSupportedAudioMimeType() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    if (typeof window.MediaRecorder.isTypeSupported === 'function') {
      if (window.MediaRecorder.isTypeSupported(mime)) return mime;
    }
  }
  return '';
}

function mimeToExtension(mimeType = '') {
  const lower = mimeType.toLowerCase();
  if (lower.includes('ogg')) return '.ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return '.m4a';
  if (lower.includes('wav')) return '.wav';
  return '.webm';
}

function MessageInput({
  roomId,
  disabled = false,
  placeholder = 'Type a message',
  restoredDraft = null,
  replyToMessage = null,
  editingMessage = null,
  externalFile = null,
  onClearReply,
  onCancelEdit,
  onSaveEdit,
  onSendMessage,
  onSendMedia,
  onSendVoice,
  onTyping,
}) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [emojiAnchor, setEmojiAnchor] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState('');

  const isTypingRef = useRef(false);
  const idleTimerRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordStreamRef = useRef(null);
  const recordChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const recordStartedAtRef = useRef(0);
  const shouldSendOnStopRef = useRef(false);
  const replyToRef = useRef(replyToMessage);
  const onSendVoiceRef = useRef(onSendVoice);
  const onClearReplyRef = useRef(onClearReply);

  useEffect(() => {
    replyToRef.current = replyToMessage;
  }, [replyToMessage]);

  useEffect(() => {
    onSendVoiceRef.current = onSendVoice;
  }, [onSendVoice]);

  useEffect(() => {
    onClearReplyRef.current = onClearReply;
  }, [onClearReply]);

  const cleanupRecording = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((track) => track.stop());
      recordStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    recordChunksRef.current = [];
  }, []);

  const cancelRecording = useCallback(() => {
    shouldSendOnStopRef.current = false;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupRecording();
      }
    } else {
      cleanupRecording();
    }
    setIsRecording(false);
    setRecordSeconds(0);
  }, [cleanupRecording]);

  const previewUrl = useMemo(() => {
    if (!selectedFile) return '';
    if (
      selectedFile.type.startsWith('image/') ||
      selectedFile.type.startsWith('video/')
    ) {
      return URL.createObjectURL(selectedFile);
    }
    return '';
  }, [selectedFile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const stopTyping = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (isTypingRef.current && onTyping) {
      isTypingRef.current = false;
      onTyping(false);
    }
  }, [onTyping]);

  // Pre-fill composer when entering edit mode
  useEffect(() => {
    if (editingMessage) {
      setSelectedFile(null);
      setText(editingMessage.content || '');
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [editingMessage]);

  // Focus composer when replying to a message
  useEffect(() => {
    if (replyToMessage) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [replyToMessage]);

  // Accept drag-and-dropped or pasted files from ChatRoom
  useEffect(() => {
    if (externalFile?.file) {
      setSelectedFile(externalFile.file);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [externalFile]);

  // Restore unsent draft if server rejects the message
  useEffect(() => {
    if (restoredDraft?.text) {
      setText((prev) => (prev.trim() ? prev : restoredDraft.text));
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [restoredDraft]);

  // Reset state on room change
  useEffect(() => {
    setText('');
    setSelectedFile(null);
    setEmojiAnchor(null);
    setUploadingMedia(false);
    setVoiceError('');
    cancelRecording();
    stopTyping();
    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
      cancelRecording();
    };
  }, [roomId, stopTyping, cancelRecording]);

  const trimmed = text.trim();
  const isEditing = Boolean(editingMessage);
  const showMicButton =
    Boolean(onSendVoice) && !isEditing && !selectedFile && trimmed.length === 0;
  const canSend =
    !disabled &&
    !uploadingMedia &&
    (selectedFile ? true : trimmed.length > 0);

  const startRecording = async () => {
    if (disabled || uploadingMedia || isRecording || !onSendVoice) return;
    setVoiceError('');

    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof window.MediaRecorder === 'undefined'
    ) {
      setVoiceError('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosenMime = pickSupportedAudioMimeType();
      const recorder = chosenMime
        ? new window.MediaRecorder(stream, { mimeType: chosenMime })
        : new window.MediaRecorder(stream);

      recordStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordChunksRef.current = [];
      shouldSendOnStopRef.current = false;
      recordStartedAtRef.current = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const shouldSend = shouldSendOnStopRef.current;
        const chunks = [...recordChunksRef.current];
        const rawMime = recorder.mimeType || chosenMime || 'audio/webm';
        const baseMime = rawMime.split(';')[0].trim() || 'audio/webm';
        const durationSeconds = Math.max(
          0.1,
          Math.round(((Date.now() - recordStartedAtRef.current) / 1000) * 10) / 10
        );

        cleanupRecording();
        setIsRecording(false);
        setRecordSeconds(0);

        if (!shouldSend || chunks.length === 0 || !onSendVoiceRef.current) {
          return;
        }

        const ext = mimeToExtension(baseMime);
        const blob = new Blob(chunks, { type: baseMime });
        const voiceFile = new File([blob], `voice-message-${Date.now()}${ext}`, {
          type: baseMime,
        });

        setUploadingMedia(true);
        try {
          const ok = await onSendVoiceRef.current(
            voiceFile,
            durationSeconds,
            replyToRef.current?.id || null
          );
          if (ok !== false && onClearReplyRef.current && replyToRef.current) {
            onClearReplyRef.current();
          }
        } finally {
          setUploadingMedia(false);
        }
      };

      stopTyping();
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);

      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartedAtRef.current) / 1000));
      }, 250);
    } catch {
      cleanupRecording();
      setIsRecording(false);
      setRecordSeconds(0);
      setVoiceError('Microphone access denied. Please allow mic permissions.');
    }
  };

  const handleSendRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cancelRecording();
      return;
    }
    shouldSendOnStopRef.current = true;
    recorder.stop();
  };

  const triggerTyping = useCallback(
    (value) => {
      if (disabled || isEditing || !onTyping) return;
      if (value.trim().length > 0) {
        if (!isTypingRef.current) {
          isTypingRef.current = true;
          onTyping(true);
        }
        if (idleTimerRef.current) {
          clearTimeout(idleTimerRef.current);
        }
        idleTimerRef.current = setTimeout(() => {
          stopTyping();
        }, TYPING_IDLE_MS);
      } else {
        stopTyping();
      }
    },
    [disabled, isEditing, onTyping, stopTyping]
  );

  const handleChange = (event) => {
    const nextValue = event.target.value;
    setText(nextValue);
    triggerTyping(nextValue);
  };

  const handleInsertEmoji = (emoji) => {
    const nextValue = `${text}${emoji}`;
    setText(nextValue);
    triggerTyping(nextValue);
    setEmojiAnchor(null);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      if (onCancelEdit && isEditing) onCancelEdit();
    }
    event.target.value = '';
  };

  const handlePaste = (event) => {
    if (disabled || isEditing) return;
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          setSelectedFile(file);
          return;
        }
      }
    }
  };

  const handleSubmit = async (event) => {
    if (event) event.preventDefault();
    if (!canSend) return;

    // 1. Edit existing message mode
    if (isEditing && onSaveEdit) {
      setUploadingMedia(true);
      try {
        const ok = await onSaveEdit(editingMessage.id, trimmed);
        if (ok !== false) {
          setText('');
        }
      } finally {
        setUploadingMedia(false);
      }
      return;
    }

    // 2. Media upload mode
    if (selectedFile && onSendMedia) {
      setUploadingMedia(true);
      try {
        const ok = await onSendMedia(
          selectedFile,
          trimmed,
          replyToMessage?.id || null
        );
        if (ok !== false) {
          setSelectedFile(null);
          setText('');
          if (onClearReply) onClearReply();
          stopTyping();
        }
      } finally {
        setUploadingMedia(false);
      }
      return;
    }

    // 3. Regular text message
    const sent = onSendMessage
      ? onSendMessage(trimmed, replyToMessage?.id || null)
      : false;
    if (sent !== false) {
      setText('');
      if (onClearReply) onClearReply();
      stopTyping();
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    } else if (event.key === 'Escape') {
      if (isEditing && onCancelEdit) {
        setText('');
        onCancelEdit();
      } else if (replyToMessage && onClearReply) {
        onClearReply();
      } else if (selectedFile) {
        setSelectedFile(null);
      }
    }
  };

  return (
    <Box
      sx={{
        backgroundColor: theme.chat.surface,
        borderTop: `1px solid ${theme.chat.border}`,
      }}
    >
      {/* Reply Preview Bar */}
      {replyToMessage && !isEditing && (
        <Box
          sx={{
            px: 2,
            py: 0.85,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
            borderBottom: `1px solid ${theme.chat.rowBorder}`,
            backgroundColor: theme.chat.panel,
          }}
        >
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            sx={{
              minWidth: 0,
              flex: 1,
              borderLeft: `3px solid ${theme.chat.accent}`,
              pl: 1.25,
            }}
          >
            <ReplyRoundedIcon
              sx={{ fontSize: 16, color: theme.chat.accent, flexShrink: 0 }}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  fontWeight: 700,
                  color: theme.chat.accent,
                  fontSize: '0.72rem',
                }}
              >
                Replying to {replyToMessage.senderName}
              </Typography>
              <Typography
                variant="caption"
                noWrap
                color="text.secondary"
                sx={{ display: 'block', fontSize: '0.74rem' }}
              >
                {replyToMessage.content ||
                  (replyToMessage.type !== 'user'
                    ? `[${replyToMessage.type}]`
                    : '')}
              </Typography>
            </Box>
          </Stack>
          <IconButton
            size="small"
            onClick={onClearReply}
            aria-label="Cancel reply"
            sx={{ color: theme.chat.textSecondary }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      )}

      {/* Edit Mode Bar */}
      {isEditing && (
        <Box
          sx={{
            px: 2,
            py: 0.85,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
            borderBottom: `1px solid ${theme.chat.rowBorder}`,
            backgroundColor: theme.chat.panel,
          }}
        >
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            sx={{
              minWidth: 0,
              flex: 1,
              borderLeft: `3px solid ${theme.chat.info}`,
              pl: 1.25,
            }}
          >
            <EditOutlinedIcon
              sx={{ fontSize: 16, color: theme.chat.info, flexShrink: 0 }}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="caption"
                sx={{
                  display: 'block',
                  fontWeight: 700,
                  color: theme.chat.info,
                  fontSize: '0.72rem',
                }}
              >
                Editing message
              </Typography>
              <Typography
                variant="caption"
                noWrap
                color="text.secondary"
                sx={{ display: 'block', fontSize: '0.74rem' }}
              >
                {editingMessage.content}
              </Typography>
            </Box>
          </Stack>
          <IconButton
            size="small"
            onClick={() => {
              setText('');
              if (onCancelEdit) onCancelEdit();
            }}
            aria-label="Cancel editing"
            sx={{ color: theme.chat.textSecondary }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      )}

      {/* Pre-send Media Attachment Preview Bar */}
      {selectedFile && !isEditing && (
        <Box
          sx={{
            px: 2,
            py: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
            borderBottom: `1px solid ${theme.chat.rowBorder}`,
            backgroundColor: theme.chat.panel,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
            {selectedFile.type.startsWith('image/') && previewUrl ? (
              <Box
                component="img"
                src={previewUrl}
                alt="Attachment preview"
                sx={{
                  width: 48,
                  height: 48,
                  objectFit: 'cover',
                  borderRadius: '4px',
                  border: `1px solid ${theme.chat.border}`,
                  flexShrink: 0,
                }}
              />
            ) : selectedFile.type.startsWith('video/') && previewUrl ? (
              <Box
                component="video"
                src={previewUrl}
                sx={{
                  width: 60,
                  height: 48,
                  objectFit: 'cover',
                  borderRadius: '4px',
                  border: `1px solid ${theme.chat.border}`,
                  flexShrink: 0,
                }}
              />
            ) : (
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: '4px',
                  border: `1px solid ${theme.chat.border}`,
                  backgroundColor: theme.chat.surface,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <DescriptionOutlinedIcon sx={{ color: theme.chat.accent }} />
              </Box>
            )}
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap sx={{ fontWeight: 600, fontSize: '0.84rem' }}>
                {selectedFile.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {formatFileSize(selectedFile.size)}
                {uploadingMedia ? ' · Uploading...' : ' · Add an optional caption below'}
              </Typography>
            </Box>
          </Stack>

          <IconButton
            size="small"
            disabled={uploadingMedia}
            onClick={() => setSelectedFile(null)}
            aria-label="Remove attachment"
            sx={{ color: theme.chat.textSecondary }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      )}

      {/* Voice recording error strip */}
      {voiceError && (
        <Box
          sx={{
            px: 2,
            py: 0.65,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: `1px solid ${theme.chat.rowBorder}`,
            backgroundColor: theme.chat.dangerSoft,
          }}
        >
          <Typography variant="caption" sx={{ color: theme.chat.danger, fontWeight: 500 }}>
            {voiceError}
          </Typography>
          <IconButton
            size="small"
            onClick={() => setVoiceError('')}
            aria-label="Dismiss voice error"
            sx={{ color: theme.chat.danger }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      )}

      {/* Composer Row (or Active Voice Recording Bar) */}
      {isRecording ? (
        <Box
          sx={{
            px: { xs: 1.25, sm: 2 },
            py: 1.15,
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
          }}
        >
          <Tooltip title="Cancel recording">
            <IconButton
              size="small"
              onClick={cancelRecording}
              aria-label="Cancel voice recording"
              sx={{
                width: 40,
                height: 40,
                borderRadius: '4px',
                border: `1px solid ${theme.chat.border}`,
                color: theme.chat.danger,
                backgroundColor: theme.chat.dangerSoft,
                '&:hover': {
                  backgroundColor: theme.chat.dangerSoft,
                  borderColor: theme.chat.danger,
                },
              }}
            >
              <DeleteOutlineRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>

          <Box
            sx={{
              flex: 1,
              height: 40,
              px: 1.5,
              borderRadius: '4px',
              backgroundColor: theme.chat.inputBg,
              border: `1px solid ${theme.chat.danger}`,
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
            }}
          >
            <Box className="record-pulse-dot" />
            <Typography
              variant="body2"
              sx={{
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                color: theme.chat.textPrimary,
              }}
            >
              {formatRecordTime(recordSeconds)}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              Recording voice message...
            </Typography>
          </Box>

          <Tooltip title="Send voice message">
            <IconButton
              onClick={handleSendRecording}
              aria-label="Send voice message"
              sx={{
                width: 40,
                height: 40,
                borderRadius: '4px',
                backgroundColor: theme.chat.accent,
                color: theme.chat.accentContrast,
                border: `1px solid ${theme.chat.accent}`,
                '&:hover': {
                  backgroundColor: theme.chat.accentHover,
                },
              }}
            >
              <SendRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      ) : (
      <Box
        component="form"
        onSubmit={handleSubmit}
        sx={{
          px: { xs: 1.25, sm: 2 },
          py: 1.15,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          hidden
          accept="image/*,video/*,audio/*,.pdf,.txt,application/pdf,text/plain"
          onChange={handleFileChange}
        />

        {/* Left icon slot: emoji picker + attach file button */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
          <Tooltip title="Emoji">
            <span>
              <IconButton
                size="small"
                disabled={disabled || uploadingMedia}
                aria-label="Open emoji picker"
                onClick={(event) => setEmojiAnchor(event.currentTarget)}
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: '4px',
                  color: emojiAnchor ? theme.chat.accent : theme.chat.textSecondary,
                  '&:hover': {
                    backgroundColor: theme.chat.surfaceHover,
                    color: theme.chat.textPrimary,
                  },
                }}
              >
                <InsertEmoticonOutlinedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>

          <Tooltip title="Attach photo, video, audio, PDF or TXT">
            <span>
              <IconButton
                size="small"
                disabled={disabled || uploadingMedia || isEditing}
                aria-label="Attach file"
                onClick={() => fileInputRef.current?.click()}
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: '4px',
                  color: selectedFile ? theme.chat.accent : theme.chat.textSecondary,
                  '&:hover': {
                    backgroundColor: theme.chat.surfaceHover,
                    color: theme.chat.textPrimary,
                  },
                }}
              >
                <AttachFileRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </Box>

        {/* Center rectangular input */}
        <Box
          sx={{
            flex: 1,
            backgroundColor: theme.chat.inputBg,
            borderRadius: '4px',
            px: 1.5,
            py: 0.75,
            border: `1px solid ${theme.chat.inputBorder}`,
            transition: 'border-color 140ms ease',
            '&:hover': {
              borderColor: theme.chat.inputBorderHover,
            },
            '&:focus-within': {
              borderColor: isEditing ? theme.chat.info : theme.chat.accent,
            },
          }}
        >
          <InputBase
            fullWidth
            multiline
            maxRows={5}
            inputRef={inputRef}
            value={text}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onBlur={stopTyping}
            disabled={disabled || uploadingMedia}
            placeholder={
              disabled
                ? 'Connecting to chat...'
                : isEditing
                ? 'Edit your message...'
                : selectedFile
                ? 'Add a caption...'
                : placeholder
            }
            inputProps={{
              'aria-label': 'Message input',
              maxLength: 2000,
            }}
            sx={{
              color: theme.chat.textPrimary,
              fontSize: '0.92rem',
              lineHeight: 1.45,
              '& textarea::placeholder': {
                color: theme.chat.textSecondary,
                opacity: 0.9,
              },
            }}
          />
        </Box>

        {/* Right submit / voice record button */}
        {showMicButton ? (
          <Tooltip title={disabled ? 'Connecting to chat...' : 'Record voice message'}>
            <span>
              <IconButton
                type="button"
                disabled={disabled || uploadingMedia}
                onClick={startRecording}
                aria-label="Record voice message"
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '4px',
                  backgroundColor: disabled || uploadingMedia
                    ? theme.chat.disabledBg
                    : theme.chat.accent,
                  color: disabled || uploadingMedia
                    ? theme.chat.textSecondary
                    : theme.chat.accentContrast,
                  border: `1px solid ${
                    disabled || uploadingMedia ? theme.chat.border : theme.chat.accent
                  }`,
                  transition: 'background-color 150ms ease',
                  '&:hover': {
                    backgroundColor: disabled || uploadingMedia
                      ? theme.chat.disabledBg
                      : theme.chat.accentHover,
                  },
                  '&.Mui-disabled': {
                    color: theme.chat.textSecondary,
                    opacity: 0.6,
                  },
                }}
              >
                {uploadingMedia ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <MicRoundedIcon fontSize="small" />
                )}
              </IconButton>
            </span>
          </Tooltip>
        ) : (
        <Tooltip
          title={
            isEditing
              ? 'Save edit (Enter)'
              : selectedFile
              ? 'Send attachment'
              : canSend
              ? 'Send message (Enter)'
              : 'Type a message to send'
          }
        >
          <span>
            <IconButton
              type="submit"
              disabled={!canSend}
              aria-label={isEditing ? 'Save edit' : 'Send message'}
              sx={{
                width: 40,
                height: 40,
                borderRadius: '4px',
                backgroundColor: canSend
                  ? isEditing
                    ? theme.chat.info
                    : theme.chat.accent
                  : theme.chat.disabledBg,
                color: canSend ? theme.chat.accentContrast : theme.chat.textSecondary,
                border: `1px solid ${
                  canSend
                    ? isEditing
                      ? theme.chat.info
                      : theme.chat.accent
                    : theme.chat.border
                }`,
                transition: 'background-color 150ms ease',
                '&:hover': {
                  backgroundColor: canSend
                    ? isEditing
                      ? theme.chat.info
                      : theme.chat.accentHover
                    : theme.chat.disabledBg,
                },
                '&.Mui-disabled': {
                  color: theme.chat.textSecondary,
                  opacity: 0.6,
                },
              }}
            >
              {uploadingMedia ? (
                <CircularProgress size={16} color="inherit" />
              ) : isEditing ? (
                <CheckRoundedIcon fontSize="small" />
              ) : (
                <SendRoundedIcon fontSize="small" />
              )}
            </IconButton>
          </span>
        </Tooltip>
        )}

        {/* Quick Emoji Popover */}
        <Popover
          open={Boolean(emojiAnchor)}
          anchorEl={emojiAnchor}
          onClose={() => setEmojiAnchor(null)}
          anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
          transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          PaperProps={{
            sx: {
              p: 1,
              width: 244,
              borderRadius: '4px',
              border: `1px solid ${theme.chat.border}`,
              backgroundColor: theme.chat.panel,
            },
          }}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(6, 1fr)',
              gap: 0.5,
            }}
          >
            {QUICK_EMOJIS.map((emoji) => (
              <IconButton
                key={emoji}
                size="small"
                onClick={() => handleInsertEmoji(emoji)}
                aria-label={`Insert ${emoji}`}
                sx={{
                  borderRadius: '4px',
                  fontSize: '1.15rem',
                  lineHeight: 1,
                  py: 0.75,
                  '&:hover': {
                    backgroundColor: theme.chat.surfaceHover,
                  },
                }}
              >
                {emoji}
              </IconButton>
            ))}
          </Box>
        </Popover>
      </Box>
      )}
    </Box>
  );
}

export default MessageInput;
