import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppBar,
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Fab,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Popover,
  Stack,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  Zoom,
  useTheme,
} from '@mui/material';
import BlockOutlinedIcon from '@mui/icons-material/BlockOutlined';
import CallMissedRoundedIcon from '@mui/icons-material/CallMissedRounded';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CleaningServicesOutlinedIcon from '@mui/icons-material/CleaningServicesOutlined';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import InsertEmoticonOutlinedIcon from '@mui/icons-material/InsertEmoticonOutlined';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded';
import ReplyRoundedIcon from '@mui/icons-material/ReplyRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import TagRoundedIcon from '@mui/icons-material/TagRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import VideocamRoundedIcon from '@mui/icons-material/VideocamRounded';
import apiClient, { API_BASE_URL, getApiErrorMessage } from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import { useCall } from '../context/CallContext';
import { useSocket } from '../context/SocketContext';
import { useThemeMode } from '../context/ThemeModeContext';
import { getAvatarColor, getInitials } from '../theme/theme';
import {
  clearCachedRoomMessages,
  getCachedMessages,
  setCachedMessages,
  transformCachedMessages,
  upsertCachedMessage,
} from '../utils/chatCache';
import { formatLastSeen } from './ContactInfoDrawer';
import MessageInput from './MessageInput';
import TypingIndicator from './TypingIndicator';
import VoiceMessagePlayer from './VoiceMessagePlayer';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const STATUS_RANK = { sent: 1, delivered: 2, read: 3 };
const URL_SPLIT_REGEX = /((?:https?:\/\/|www\.)[^\s<]+)/gi;
const TRAILING_PUNCT_REGEX = /[.,)!?;:]+$/;

/**
 * Safely splits message text into plain text nodes and clickable http(s) links.
 * Never uses dangerouslySetInnerHTML and only allows http: / https: protocols.
 */
function renderMessageText(text, { isOwn, theme }) {
  if (!text) return null;
  const parts = String(text).split(URL_SPLIT_REGEX);
  const linkColor = isOwn
    ? theme.palette.mode === 'dark'
      ? theme.chat.bubbleOutgoingSender
      : theme.chat.info
    : theme.chat.info;

  return parts.map((part, index) => {
    if (!part) return null;
    const isCandidate = /^(?:https?:\/\/|www\.)/i.test(part);
    if (!isCandidate) {
      return <React.Fragment key={`t-${index}`}>{part}</React.Fragment>;
    }

    const trailingMatch = part.match(TRAILING_PUNCT_REGEX);
    const trailing = trailingMatch ? trailingMatch[0] : '';
    const rawUrl = trailing ? part.slice(0, -trailing.length) : part;
    if (!rawUrl) {
      return <React.Fragment key={`t-${index}`}>{part}</React.Fragment>;
    }

    const candidateHref = /^www\./i.test(rawUrl) ? `https://${rawUrl}` : rawUrl;
    let safeHref = null;
    try {
      const parsed = new URL(candidateHref);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeHref = parsed.href;
      }
    } catch {
      safeHref = null;
    }

    if (!safeHref) {
      return <React.Fragment key={`t-${index}`}>{part}</React.Fragment>;
    }

    return (
      <React.Fragment key={`l-${index}`}>
        <Box
          component="a"
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          sx={{
            color: linkColor,
            textDecoration: 'underline',
            wordBreak: 'break-all',
            '&:hover': {
              opacity: 0.85,
            },
          }}
        >
          {rawUrl}
        </Box>
        {trailing}
      </React.Fragment>
    );
  });
}

function pickHigherStatus(current, next) {
  const c = STATUS_RANK[current] || 0;
  const n = STATUS_RANK[next] || 0;
  return n >= c ? next : current;
}

function resolveMediaUrl(url) {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  const origin = API_BASE_URL.replace(/\/api\/v1$/i, '').replace(/\/+$/, '');
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${origin}${path}`;
}

function formatFileSize(bytes = 0) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCallDuration(secs = 0) {
  if (!secs || secs <= 0) return '';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function normalizeReply(rawReply) {
  if (!rawReply) return null;
  if (typeof rawReply === 'string') {
    return { id: rawReply, senderName: '', content: '', type: 'user', isRefOnly: true };
  }
  const id = String(rawReply._id || rawReply.id || '');
  if (!id) return null;
  const senderObj =
    rawReply.sender && typeof rawReply.sender === 'object' ? rawReply.sender : null;
  return {
    id,
    senderName: rawReply.senderUsername || senderObj?.username || 'Message',
    content: rawReply.isDeletedForEveryone
      ? 'This message was deleted'
      : String(rawReply.text ?? rawReply.content ?? ''),
    type: rawReply.type || 'user',
    isRefOnly: false,
  };
}

function normalizeMessage(raw, index = 0) {
  if (!raw || typeof raw !== 'object') return null;

  const senderObj =
    raw.sender && typeof raw.sender === 'object'
      ? raw.sender
      : raw.user && typeof raw.user === 'object'
      ? raw.user
      : raw.author && typeof raw.author === 'object'
      ? raw.author
      : null;

  const senderId = String(
    senderObj?._id ||
      senderObj?.id ||
      (typeof raw.sender === 'string' ? raw.sender : '') ||
      raw.senderId ||
      raw.userId ||
      ''
  );

  const senderName =
    raw.senderUsername ||
    senderObj?.username ||
    raw.senderName ||
    senderObj?.name ||
    raw.username ||
    raw.authorName ||
    'Unknown';

  const isDeletedForEveryone = Boolean(raw.isDeletedForEveryone);
  const allowedTypes = ['user', 'system', 'image', 'video', 'audio', 'file', 'call'];
  const type = allowedTypes.includes(raw.type) ? raw.type : 'user';
  const systemEvent = raw.systemEvent || null;
  const content = isDeletedForEveryone
    ? raw.text || 'This message was deleted'
    : String(raw.text ?? raw.content ?? raw.message ?? '');

  const timestamp =
    raw.createdAt || raw.timestamp || raw.sentAt || new Date().toISOString();

  const rawRoom = raw.room || raw.roomId;
  const roomId =
    rawRoom && typeof rawRoom === 'object'
      ? rawRoom._id || rawRoom.id || ''
      : rawRoom || '';

  const fallbackKey = `${senderId}-${timestamp}-${content.slice(0, 24)}-${index}`;
  const id = String(raw._id || raw.id || raw.clientMessageId || fallbackKey);

  const status = raw.status || 'sent';
  const deliveredTo = Array.isArray(raw.deliveredTo)
    ? raw.deliveredTo.map((x) => String(x))
    : [];
  const readBy = Array.isArray(raw.readBy)
    ? raw.readBy.map((x) => String(x))
    : [];

  const reactions = Array.isArray(raw.reactions)
    ? raw.reactions.map((r) => ({
        emoji: r.emoji,
        count: Number(r.count ?? r.userIds?.length ?? 0),
        userIds: Array.isArray(r.userIds) ? r.userIds.map((u) => String(u)) : [],
        users: Array.isArray(r.users) ? r.users : [],
      }))
    : [];

  return {
    id,
    roomId: roomId ? String(roomId) : '',
    senderId,
    senderName,
    content,
    timestamp,
    type,
    systemEvent,
    media: raw.media || null,
    callInfo: raw.callInfo || null,
    reactions,
    replyTo: normalizeReply(raw.replyTo),
    isEdited: Boolean(raw.isEdited),
    editedAt: raw.editedAt || null,
    status,
    deliveredTo,
    readBy,
    isDeletedForEveryone,
    hasServerId: Boolean(raw._id || raw.id),
  };
}

function formatMessageTime(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getDateKey(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'unknown';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatDateLabel(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (getDateKey(date) === getDateKey(today)) return 'Today';
  if (getDateKey(date) === getDateKey(yesterday)) return 'Yesterday';

  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

function formatTypingSubtitle(typingUsers) {
  if (!typingUsers || typingUsers.length === 0) return '';
  if (typingUsers.length === 1) return `${typingUsers[0].username} is typing...`;
  if (typingUsers.length === 2) {
    return `${typingUsers[0].username} and ${typingUsers[1].username} are typing...`;
  }
  return `${typingUsers.length} people are typing...`;
}

function ChatRoom({
  activeRoom,
  onOpenRoomsDrawer,
  onToggleOnlineDrawer,
  onOpenGroupInfo,
  onOpenContactInfo,
  onClearChat,
  onToggleBlockUser,
  onMessagesRead,
  onLastMessage,
  onlineCount = 0,
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const { isDark, toggleMode } = useThemeMode();
  const { user } = useAuth();
  const { startCall, joinCall, activeCall: myActiveCall } = useCall();
  const {
    socket,
    isConnected,
    typingUsers,
    socketError,
    clearSocketError,
    joinRoom,
    leaveRoom,
    sendMessage,
    reactMessage,
    emitTyping,
    markAsRead,
  } = useSocket();

  const [messages, setMessages] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [sendError, setSendError] = useState('');
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteMenuAnchor, setDeleteMenuAnchor] = useState(null);
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const [headerMenuAnchor, setHeaderMenuAnchor] = useState(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [headerActionBusy, setHeaderActionBusy] = useState(false);

  // Reactions, Reply, Edit, Media Lightbox & Drag-Drop state
  const [reactAnchor, setReactAnchor] = useState(null);
  const [reactTargetMsg, setReactTargetMsg] = useState(null);
  const [replyToMessage, setReplyToMessage] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [externalFile, setExternalFile] = useState(null);

  const feedRef = useRef(null);
  const bottomRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const msgRefs = useRef(new Map());

  const activeRoomId = String(activeRoom?._id || activeRoom?.id || '');
  const currentUserId = user?.id ? String(user.id) : '';

  const activeRoomIdRef = useRef(activeRoomId);
  const currentUserIdRef = useRef(currentUserId);
  const onLastMessageRef = useRef(onLastMessage);
  const onMessagesReadRef = useRef(onMessagesRead);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    onLastMessageRef.current = onLastMessage;
  }, [onLastMessage]);

  useEffect(() => {
    onMessagesReadRef.current = onMessagesRead;
  }, [onMessagesRead]);

  const scrollToBottom = useCallback((behavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
    setShowScrollBottom(false);
    setHasNewBelow(false);
    isNearBottomRef.current = true;
  }, []);

  const scrollToMessage = useCallback((targetId) => {
    const el = msgRefs.current.get(String(targetId));
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(String(targetId));
    setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === String(targetId) ? '' : prev));
    }, 1800);
  }, []);

  const appendMessage = useCallback(
    (rawPayload) => {
      const incoming = normalizeMessage(rawPayload);
      if (!incoming) return;
      if (incoming.type === 'user' && !incoming.content.trim()) return;

      const currentRoomId = activeRoomIdRef.current;
      if (!currentRoomId) return;

      if (incoming.roomId && String(incoming.roomId) !== currentRoomId) {
        return;
      }

      upsertCachedMessage(currentRoomId, incoming);

      setMessages((prev) => {
        if (incoming.hasServerId && prev.some((m) => m.id === incoming.id)) {
          return prev;
        }
        if (!incoming.hasServerId) {
          const isDuplicate = prev.some(
            (m) =>
              m.senderId === incoming.senderId &&
              m.content === incoming.content &&
              Math.abs(new Date(m.timestamp) - new Date(incoming.timestamp)) < 1500
          );
          if (isDuplicate) return prev;
        }
        return [...prev, incoming];
      });

      if (onLastMessageRef.current) {
        onLastMessageRef.current(currentRoomId, incoming);
      }

      const isMine =
        currentUserIdRef.current && incoming.senderId === currentUserIdRef.current;

      if (
        !isMine &&
        incoming.type !== 'system' &&
        incoming.type !== 'call' &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        document.hasFocus()
      ) {
        markAsRead(currentRoomId);
        if (onMessagesReadRef.current) {
          onMessagesReadRef.current(currentRoomId);
        }
      }

      if (isMine || isNearBottomRef.current) {
        requestAnimationFrame(() => scrollToBottom('smooth'));
      } else {
        setHasNewBelow(true);
      }
    },
    [scrollToBottom, markAsRead]
  );

  const handleScroll = useCallback(() => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom);
    if (nearBottom) {
      setHasNewBelow(false);
    }
  }, []);

  const isGroupRoom = Boolean(activeRoom && !activeRoom.isDirect);
  const isBlockedByMe = Boolean(activeRoom?.isDirect && activeRoom?.isBlockedByMe);
  const hasBlockedMe = Boolean(activeRoom?.isDirect && activeRoom?.hasBlockedMe);
  const dmTargetUserId =
    activeRoom?.directUserId || activeRoom?.otherUser?._id || activeRoom?.otherUser?.id || '';
  const isAdminsOnlyBlocked = Boolean(
    isGroupRoom && activeRoom?.adminsOnlyChat && !activeRoom?.isAdmin
  );
  const pendingRequestsCount = Number(activeRoom?.pendingRequestsCount || 0);
  const ongoingRoomCall =
    activeRoom?.activeCall && activeRoom.activeCall.callId !== myActiveCall?.callId
      ? activeRoom.activeCall
      : null;

  // Reset room-local UI states on room change
  useEffect(() => {
    setSearchOpen(false);
    setSearchQuery('');
    setSendError('');
    setRestoredDraft(null);
    setDeleteMenuAnchor(null);
    setSelectedMessage(null);
    setHeaderMenuAnchor(null);
    setConfirmClearAllOpen(false);
    setReactAnchor(null);
    setReactTargetMsg(null);
    setReplyToMessage(null);
    setEditingMessage(null);
    setIsDragOver(false);
    clearSocketError();
  }, [activeRoomId, clearSocketError]);

  // Join socket room & mark read
  useEffect(() => {
    if (!activeRoomId) return undefined;
    joinRoom(activeRoomId);
    markAsRead(activeRoomId);
    if (onMessagesReadRef.current) {
      onMessagesReadRef.current(activeRoomId);
    }
    apiClient.post(`/rooms/${encodeURIComponent(activeRoomId)}/read`).catch(() => {});

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        markAsRead(activeRoomId);
        if (onMessagesReadRef.current) {
          onMessagesReadRef.current(activeRoomId);
        }
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      leaveRoom(activeRoomId);
    };
  }, [activeRoomId, joinRoom, leaveRoom, markAsRead]);

  // Fetch room message history on room switch (instant cache-first, silent background refresh)
  useEffect(() => {
    if (!activeRoomId) {
      setMessages([]);
      setHistoryError('');
      setLoadingHistory(false);
      return undefined;
    }

    let cancelled = false;
    const cached = getCachedMessages(activeRoomId);
    const hasCached = cached !== null;

    setHistoryError('');
    setShowScrollBottom(false);
    setHasNewBelow(false);
    isNearBottomRef.current = true;

    if (hasCached) {
      setMessages(cached);
      setLoadingHistory(false);
      if (cached.length > 0 && onLastMessageRef.current) {
        onLastMessageRef.current(activeRoomId, cached[cached.length - 1]);
      }
      requestAnimationFrame(() => scrollToBottom('auto'));
    } else {
      setMessages([]);
      setLoadingHistory(true);
    }

    async function fetchHistory() {
      try {
        const data = await apiClient.get(
          `/rooms/${encodeURIComponent(activeRoomId)}/messages`
        );
        if (cancelled) return;
        const payload = data?.data || data;
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.messages)
          ? payload.messages
          : [];
        const normalized = list
          .map((item, idx) => normalizeMessage(item, idx))
          .filter(Boolean);
        setCachedMessages(activeRoomId, normalized);
        setMessages(normalized);
        if (normalized.length > 0 && onLastMessageRef.current) {
          onLastMessageRef.current(activeRoomId, normalized[normalized.length - 1]);
        }
        if (!hasCached || isNearBottomRef.current) {
          requestAnimationFrame(() => scrollToBottom('auto'));
        }
      } catch (err) {
        if (cancelled || hasCached) return;
        setHistoryError(
          getApiErrorMessage(err, 'Failed to load message history for this room.')
        );
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    }

    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [activeRoomId, scrollToBottom]);

  // Real-time Socket.io message listeners
  useEffect(() => {
    if (!socket) return undefined;

    const handleIncomingMessage = (payload) => appendMessage(payload);

    const handleSocketError = (payload) => {
      const errMessage =
        typeof payload === 'string'
          ? payload
          : payload?.message || payload?.error || 'Could not send message.';
      setSendError(errMessage);
    };

    const handleMessageDeleted = (payload) => {
      if (!payload) return;
      const roomId = String(payload.roomId || payload.room || '');
      const messageId = String(payload.messageId || payload._id || payload.id || '');
      if (!messageId) return;

      const applyDelete = (list) => {
        if (payload.scope === 'me') {
          return list.filter((m) => m.id !== messageId);
        }
        if (payload.scope === 'everyone' || payload.isDeletedForEveryone) {
          return list.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  isDeletedForEveryone: true,
                  content: payload.text || 'This message was deleted',
                  media: null,
                  reactions: [],
                }
              : m
          );
        }
        return list;
      };

      const targetRoomId = roomId || activeRoomIdRef.current;
      if (targetRoomId) {
        transformCachedMessages(targetRoomId, applyDelete);
      }
      if (roomId && activeRoomIdRef.current && roomId !== activeRoomIdRef.current) return;
      setMessages(applyDelete);
    };

    const handleMessageReactionUpdated = (payload) => {
      if (!payload) return;
      const roomId = String(payload.roomId || '');
      const messageId = String(payload.messageId || '');
      if (!messageId) return;
      const nextReactions = Array.isArray(payload.reactions) ? payload.reactions : [];
      const applyReaction = (list) =>
        list.map((m) => (m.id === messageId ? { ...m, reactions: nextReactions } : m));

      const targetRoomId = roomId || activeRoomIdRef.current;
      if (targetRoomId) {
        transformCachedMessages(targetRoomId, applyReaction);
      }
      if (roomId && activeRoomIdRef.current && roomId !== activeRoomIdRef.current) return;
      setMessages(applyReaction);
    };

    const handleMessageEdited = (payload) => {
      if (!payload) return;
      const roomId = String(payload.roomId || '');
      const messageId = String(payload.messageId || '');
      if (!messageId) return;
      const applyEdit = (list) =>
        list.map((m) =>
          m.id === messageId
            ? {
                ...m,
                content: payload.text ?? m.content,
                isEdited: Boolean(payload.isEdited ?? true),
                editedAt: payload.editedAt || new Date().toISOString(),
              }
            : m
        );

      const targetRoomId = roomId || activeRoomIdRef.current;
      if (targetRoomId) {
        transformCachedMessages(targetRoomId, applyEdit);
      }
      if (roomId && activeRoomIdRef.current && roomId !== activeRoomIdRef.current) return;
      setMessages(applyEdit);
    };

    const handleChatCleared = (payload) => {
      if (!payload) return;
      const roomId = String(payload.roomId || payload.room || '');
      if (roomId) {
        clearCachedRoomMessages(roomId);
      }
      if (roomId && activeRoomIdRef.current && roomId === activeRoomIdRef.current) {
        setMessages([]);
      }
    };

    const handleMessagesDelivered = (payload) => {
      if (!payload) return;
      const roomId = String(payload.roomId || '');
      const statusMap = payload.statusMap || {};
      const idSet = new Set(
        Array.isArray(payload.messageIds) ? payload.messageIds.map(String) : []
      );
      const applyDelivered = (list) =>
        list.map((m) => {
          if (statusMap[m.id]) {
            return { ...m, status: pickHigherStatus(m.status, statusMap[m.id]) };
          }
          if (idSet.has(m.id)) {
            return { ...m, status: pickHigherStatus(m.status, 'delivered') };
          }
          return m;
        });

      const targetRoomId = roomId || activeRoomIdRef.current;
      if (targetRoomId) {
        transformCachedMessages(targetRoomId, applyDelivered);
      }
      if (roomId && activeRoomIdRef.current && roomId !== activeRoomIdRef.current) return;
      setMessages(applyDelivered);
    };

    const handleMessagesRead = (payload) => {
      if (!payload) return;
      const roomId = String(payload.roomId || '');
      const readerId = String(payload.userId || '');
      if (readerId && readerId === currentUserIdRef.current && onMessagesReadRef.current) {
        onMessagesReadRef.current(roomId || activeRoomIdRef.current);
      }
      const statusMap = payload.statusMap || {};
      const idSet = new Set(
        Array.isArray(payload.messageIds) ? payload.messageIds.map(String) : []
      );
      const applyRead = (list) =>
        list.map((m) => {
          if (statusMap[m.id]) {
            return { ...m, status: pickHigherStatus(m.status, statusMap[m.id]) };
          }
          if (idSet.has(m.id)) {
            return { ...m, status: 'read' };
          }
          if (
            idSet.size === 0 &&
            readerId &&
            readerId !== currentUserIdRef.current &&
            m.senderId === currentUserIdRef.current &&
            m.type !== 'system'
          ) {
            return { ...m, status: 'read' };
          }
          return m;
        });

      const targetRoomId = roomId || activeRoomIdRef.current;
      if (targetRoomId) {
        transformCachedMessages(targetRoomId, applyRead);
      }
      if (roomId && activeRoomIdRef.current && roomId !== activeRoomIdRef.current) return;
      setMessages(applyRead);
    };

    const handleSystemMessage = (payload) => {
      if (!payload?.message) return;
      const roomId = String(
        payload.roomId || payload.message.room || payload.message.roomId || ''
      );
      if (roomId && activeRoomIdRef.current && roomId === activeRoomIdRef.current) {
        appendMessage({ ...payload.message, roomId, type: 'system' });
      }
    };

    socket.on('chatMessage', handleIncomingMessage);
    socket.on('error', handleSocketError);
    socket.on('messageDeleted', handleMessageDeleted);
    socket.on('messageReactionUpdated', handleMessageReactionUpdated);
    socket.on('messageEdited', handleMessageEdited);
    socket.on('chatCleared', handleChatCleared);
    socket.on('messagesDelivered', handleMessagesDelivered);
    socket.on('messagesRead', handleMessagesRead);
    socket.on('systemMessage', handleSystemMessage);

    return () => {
      socket.off('chatMessage', handleIncomingMessage);
      socket.off('error', handleSocketError);
      socket.off('messageDeleted', handleMessageDeleted);
      socket.off('messageReactionUpdated', handleMessageReactionUpdated);
      socket.off('messageEdited', handleMessageEdited);
      socket.off('chatCleared', handleChatCleared);
      socket.off('messagesDelivered', handleMessagesDelivered);
      socket.off('messagesRead', handleMessagesRead);
      socket.off('systemMessage', handleSystemMessage);
    };
  }, [socket, appendMessage]);

  const handleHeaderClearChat = async (scope) => {
    if (!activeRoomId || !onClearChat || headerActionBusy) return;
    setHeaderMenuAnchor(null);
    setHeaderActionBusy(true);
    setSendError('');
    try {
      await onClearChat(activeRoomId, scope);
      clearCachedRoomMessages(activeRoomId);
      setMessages([]);
      setConfirmClearAllOpen(false);
    } catch (err) {
      setConfirmClearAllOpen(false);
      setSendError(getApiErrorMessage(err, 'Could not clear chat.'));
    } finally {
      setHeaderActionBusy(false);
    }
  };

  const handleHeaderToggleBlock = async () => {
    if (!dmTargetUserId || !onToggleBlockUser || headerActionBusy) return;
    setHeaderMenuAnchor(null);
    setHeaderActionBusy(true);
    setSendError('');
    try {
      await onToggleBlockUser(dmTargetUserId, !isBlockedByMe);
    } catch (err) {
      setSendError(
        getApiErrorMessage(
          err,
          isBlockedByMe ? 'Could not unblock user.' : 'Could not block user.'
        )
      );
    } finally {
      setHeaderActionBusy(false);
    }
  };

  const handleOpenDeleteMenu = (event, message) => {
    event.stopPropagation();
    setDeleteMenuAnchor(event.currentTarget);
    setSelectedMessage(message);
  };

  const handleCloseDeleteMenu = () => {
    setDeleteMenuAnchor(null);
    setSelectedMessage(null);
  };

  const handleDeleteMessage = async (scope) => {
    if (!selectedMessage || !activeRoomId || deletingMessage) return;
    const targetId = selectedMessage.id;
    setDeletingMessage(true);
    setSendError('');
    handleCloseDeleteMenu();

    try {
      await apiClient.delete(
        `/rooms/${encodeURIComponent(activeRoomId)}/messages/${encodeURIComponent(
          targetId
        )}?scope=${scope}`
      );
      const applyLocalDelete = (list) =>
        scope === 'me'
          ? list.filter((m) => m.id !== targetId)
          : list.map((m) =>
              m.id === targetId
                ? {
                    ...m,
                    isDeletedForEveryone: true,
                    content: 'This message was deleted',
                    media: null,
                    reactions: [],
                  }
                : m
            );
      transformCachedMessages(activeRoomId, applyLocalDelete);
      setMessages(applyLocalDelete);
    } catch (err) {
      setSendError(getApiErrorMessage(err, 'Could not delete message.'));
    } finally {
      setDeletingMessage(false);
    }
  };

  const handleSendMessage = useCallback(
    (text, replyTo = null) => {
      if (!activeRoomId) {
        setSendError('Select a room before sending a message.');
        return false;
      }
      setSendError('');
      clearSocketError();

      const emitted = sendMessage(
        activeRoomId,
        text,
        (ack) => {
          if (ack?.error || ack?.ok === false) {
            const errMessage =
              ack?.error || ack?.message || 'Failed to send message.';
            setSendError(errMessage);
            setRestoredDraft({ text, id: Date.now() });
            return;
          }
          const ackMessage = ack?.message || ack?.data || null;
          if (
            ackMessage &&
            typeof ackMessage === 'object' &&
            (ackMessage._id || ackMessage.id)
          ) {
            appendMessage(ackMessage);
          }
        },
        replyTo
      );

      if (!emitted) {
        setSendError('Not connected to chat server. Please wait for reconnection.');
      }
      return emitted;
    },
    [activeRoomId, sendMessage, clearSocketError, appendMessage]
  );

  const handleSendMedia = useCallback(
    async (file, caption, replyTo = null) => {
      if (!activeRoomId || !file) return false;
      setSendError('');
      const formData = new FormData();
      formData.append('file', file);
      if (caption) formData.append('caption', caption);
      if (replyTo) formData.append('replyTo', replyTo);

      try {
        const data = await apiClient.post(
          `/rooms/${encodeURIComponent(activeRoomId)}/messages/media`,
          formData,
          { timeoutMs: 60000 }
        );
        const saved = data?.message || data?.data?.message || data;
        if (saved && (saved._id || saved.id)) {
          appendMessage(saved);
        }
        return true;
      } catch (err) {
        setSendError(getApiErrorMessage(err, 'Could not upload attachment.'));
        return false;
      }
    },
    [activeRoomId, appendMessage]
  );

  const handleSendVoice = useCallback(
    async (file, duration, replyTo = null) => {
      if (!activeRoomId || !file) return false;
      setSendError('');
      const formData = new FormData();
      formData.append('file', file);
      if (Number.isFinite(duration) && duration >= 0) {
        formData.append('duration', String(Math.round(duration * 10) / 10));
      }
      if (replyTo) formData.append('replyTo', replyTo);

      try {
        const data = await apiClient.post(
          `/rooms/${encodeURIComponent(activeRoomId)}/messages/media`,
          formData,
          { timeoutMs: 60000 }
        );
        const saved = data?.message || data?.data?.message || data;
        if (saved && (saved._id || saved.id)) {
          appendMessage(saved);
        }
        return true;
      } catch (err) {
        setSendError(getApiErrorMessage(err, 'Could not upload voice message.'));
        return false;
      }
    },
    [activeRoomId, appendMessage]
  );

  const handleSaveEdit = useCallback(
    async (messageId, nextText) => {
      if (!activeRoomId || !messageId || !nextText.trim()) return false;
      setSendError('');
      try {
        const data = await apiClient.patch(
          `/rooms/${encodeURIComponent(activeRoomId)}/messages/${encodeURIComponent(
            messageId
          )}`,
          { text: nextText.trim() }
        );
        const updated = data?.message || data?.data?.message;
        const applyLocalEdit = (list) =>
          list.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  content: updated?.text ?? nextText.trim(),
                  isEdited: true,
                  editedAt: updated?.editedAt || new Date().toISOString(),
                }
              : m
          );
        transformCachedMessages(activeRoomId, applyLocalEdit);
        setMessages(applyLocalEdit);
        setEditingMessage(null);
        return true;
      } catch (err) {
        setSendError(getApiErrorMessage(err, 'Could not edit message.'));
        return false;
      }
    },
    [activeRoomId]
  );

  const handleToggleReaction = useCallback(
    (messageId, emoji) => {
      if (!activeRoomId || !messageId || !emoji) return;
      const sent = reactMessage(activeRoomId, messageId, emoji);
      if (!sent) {
        apiClient
          .post(
            `/rooms/${encodeURIComponent(activeRoomId)}/messages/${encodeURIComponent(
              messageId
            )}/reactions`,
            { emoji }
          )
          .then((data) => {
            const nextReactions = data?.reactions || data?.data?.reactions;
            if (Array.isArray(nextReactions)) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId ? { ...m, reactions: nextReactions } : m
                )
              );
            }
          })
          .catch(() => {});
      }
    },
    [activeRoomId, reactMessage]
  );

  const handleTyping = useCallback(
    (isTyping) => {
      if (!activeRoomId) return;
      emitTyping(activeRoomId, isTyping);
    },
    [activeRoomId, emitTyping]
  );

  // Drag-and-drop file handlers
  const handleDragOver = (event) => {
    if (!activeRoom || isBlockedByMe || hasBlockedMe || isAdminsOnlyBlocked) return;
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      if (!isDragOver) setIsDragOver(true);
    }
  };

  const handleDragLeave = (event) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setIsDragOver(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragOver(false);
    if (!activeRoom || isBlockedByMe || hasBlockedMe || isAdminsOnlyBlocked) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      setExternalFile({ file, id: Date.now() });
    }
  };

  const handleStartCall = (callType) => {
    if (!activeRoomId || isBlockedByMe || hasBlockedMe) return;
    startCall(activeRoomId, callType, {
      roomName: activeRoom?.name,
      isDirect: Boolean(activeRoom?.isDirect),
    });
  };

  const messageMap = useMemo(() => {
    const map = new Map();
    messages.forEach((m) => map.set(m.id, m));
    return map;
  }, [messages]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleMessages = useMemo(() => {
    if (!normalizedQuery) return messages;
    return messages.filter(
      (msg) =>
        msg.content.toLowerCase().includes(normalizedQuery) ||
        msg.senderName.toLowerCase().includes(normalizedQuery)
    );
  }, [messages, normalizedQuery]);

  const groupedItems = useMemo(() => {
    const items = [];
    let lastDateKey = null;
    let lastSenderKey = null;

    visibleMessages.forEach((msg, index) => {
      const dateKey = getDateKey(msg.timestamp);
      if (dateKey !== lastDateKey) {
        items.push({
          type: 'date',
          key: `date-${dateKey}-${index}`,
          label: formatDateLabel(msg.timestamp),
        });
        lastDateKey = dateKey;
        lastSenderKey = null;
      }

      const senderKey = msg.type === 'system' || msg.type === 'call'
        ? null
        : msg.senderId || msg.senderName;
      const isGrouped = Boolean(senderKey && senderKey === lastSenderKey);
      items.push({
        type: 'message',
        key: msg.id,
        message: msg,
        isGrouped,
      });
      lastSenderKey = senderKey;
    });

    return items;
  }, [visibleMessages]);

  const typingSubtitle = formatTypingSubtitle(typingUsers);
  const dmOtherOnline = Boolean(activeRoom?.isDirect && activeRoom?.otherUser?.isOnline);
  const dmPresenceText = activeRoom?.isDirect
    ? dmOtherOnline
      ? 'online'
      : formatLastSeen(activeRoom?.otherUser?.lastSeen)
    : '';
  const subtitleText = typingSubtitle
    ? typingSubtitle
    : activeRoom?.isDirect
    ? dmPresenceText
    : `${onlineCount} online`;
  const isSubtitleHighlighted = Boolean(
    typingSubtitle || (activeRoom?.isDirect && dmOtherOnline)
  );
  const headerClickable = Boolean(
    (isGroupRoom && onOpenGroupInfo) || (activeRoom?.isDirect && onOpenContactInfo)
  );

  return (
    <Box
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      sx={{
        flex: 1,
        height: '100%',
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        backgroundColor: theme.chat.canvas,
      }}
    >
      {/* Drag-and-drop overlay */}
      {isDragOver && (
        <Box
          sx={{
            position: 'absolute',
            inset: 8,
            zIndex: 30,
            borderRadius: '6px',
            border: `2px dashed ${theme.chat.accent}`,
            backgroundColor: theme.chat.accentSoft,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            gap: 1,
          }}
        >
          <UploadFileRoundedIcon sx={{ fontSize: 42, color: theme.chat.accent }} />
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: theme.chat.accent }}>
            Drop file to send
          </Typography>
        </Box>
      )}

      {/* Top AppBar */}
      <AppBar position="static" elevation={0}>
        <Toolbar sx={{ minHeight: '60px !important', px: { xs: 1, sm: 2 }, gap: 1 }}>
          <IconButton
            onClick={onOpenRoomsDrawer}
            aria-label="Open rooms drawer"
            sx={{ display: { md: 'none' }, color: theme.chat.textPrimary }}
          >
            <MenuRoundedIcon />
          </IconButton>

          {activeRoom ? (
            <Stack
              direction="row"
              spacing={1.25}
              alignItems="center"
              onClick={
                isGroupRoom && onOpenGroupInfo
                  ? onOpenGroupInfo
                  : activeRoom?.isDirect && onOpenContactInfo
                  ? onOpenContactInfo
                  : undefined
              }
              sx={{
                flex: 1,
                minWidth: 0,
                cursor: headerClickable ? 'pointer' : 'default',
                borderRadius: '4px',
                py: 0.5,
                px: 0.5,
                ml: -0.5,
                '&:hover': headerClickable
                  ? { backgroundColor: theme.chat.surfaceHover }
                  : undefined,
              }}
            >
              <Badge
                overlap="rectangular"
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                variant="dot"
                invisible={!dmOtherOnline}
                sx={{
                  flexShrink: 0,
                  '& .MuiBadge-badge': {
                    backgroundColor: theme.chat.online,
                    boxShadow: `0 0 0 2px ${theme.chat.surface}`,
                    width: 9,
                    height: 9,
                    borderRadius: '2px',
                  },
                }}
              >
                <Avatar
                  variant="rounded"
                  sx={{
                    width: 38,
                    height: 38,
                    borderRadius: '4px',
                    backgroundColor: activeRoom.isDirect
                      ? getAvatarColor(activeRoom.name, mode)
                      : theme.chat.accentSoft,
                    border: activeRoom.isDirect
                      ? 'none'
                      : `1px solid ${theme.chat.accentBorder}`,
                    color: activeRoom.isDirect
                      ? theme.chat.avatarText
                      : theme.chat.accent,
                    fontSize: '0.82rem',
                    fontWeight: 700,
                  }}
                >
                  {activeRoom.isDirect ? (
                    getInitials(activeRoom.name)
                  ) : activeRoom.isPrivate ? (
                    <LockOutlinedIcon fontSize="small" />
                  ) : (
                    <TagRoundedIcon fontSize="small" />
                  )}
                </Avatar>
              </Badge>
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={0.6} alignItems="center">
                  <Typography
                    variant="subtitle1"
                    noWrap
                    sx={{ fontWeight: 600, lineHeight: 1.2, fontSize: '0.96rem' }}
                  >
                    {activeRoom.name}
                  </Typography>
                  {isGroupRoom && activeRoom.isPrivate && (
                    <LockOutlinedIcon
                      sx={{ fontSize: 14, color: theme.chat.textSecondary }}
                    />
                  )}
                </Stack>
                <Typography
                  variant="caption"
                  noWrap
                  sx={{
                    display: 'block',
                    lineHeight: 1.2,
                    fontWeight: isSubtitleHighlighted ? 600 : 400,
                    color: typingSubtitle
                      ? theme.chat.accent
                      : dmOtherOnline
                      ? theme.chat.online
                      : theme.chat.textSecondary,
                  }}
                >
                  {subtitleText}
                </Typography>
              </Box>
            </Stack>
          ) : (
            <Typography variant="subtitle1" sx={{ flex: 1, fontWeight: 600 }}>
              boomchat
            </Typography>
          )}

          {/* Header Utility Icons */}
          <Stack direction="row" spacing={0.5} alignItems="center">
            {activeRoom && !isBlockedByMe && !hasBlockedMe && (
              <>
                <Tooltip title="Audio call">
                  <IconButton
                    size="small"
                    onClick={() => handleStartCall('audio')}
                    aria-label="Start audio call"
                    sx={{
                      width: 34,
                      height: 34,
                      borderRadius: '4px',
                      color: theme.chat.textSecondary,
                      '&:hover': {
                        backgroundColor: theme.chat.accentSoft,
                        color: theme.chat.accent,
                      },
                    }}
                  >
                    <CallRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>

                <Tooltip title="Video call">
                  <IconButton
                    size="small"
                    onClick={() => handleStartCall('video')}
                    aria-label="Start video call"
                    sx={{
                      width: 34,
                      height: 34,
                      borderRadius: '4px',
                      color: theme.chat.textSecondary,
                      '&:hover': {
                        backgroundColor: theme.chat.accentSoft,
                        color: theme.chat.accent,
                      },
                    }}
                  >
                    <VideocamRoundedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </>
            )}

            {activeRoom && (
              <Tooltip title="Search in chat">
                <IconButton
                  size="small"
                  onClick={() =>
                    setSearchOpen((prev) => {
                      if (prev) setSearchQuery('');
                      return !prev;
                    })
                  }
                  aria-label="Search messages in chat"
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '4px',
                    color: searchOpen ? theme.chat.accent : theme.chat.textSecondary,
                    backgroundColor: searchOpen ? theme.chat.accentSoft : 'transparent',
                    '&:hover': {
                      backgroundColor: theme.chat.surfaceHover,
                      color: theme.chat.textPrimary,
                    },
                  }}
                >
                  <SearchRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}

            {isGroupRoom && onOpenGroupInfo && (
              <Tooltip title="Group info & settings">
                <IconButton
                  size="small"
                  onClick={onOpenGroupInfo}
                  aria-label="Open group info and settings"
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '4px',
                    position: 'relative',
                    color: theme.chat.textSecondary,
                    '&:hover': {
                      backgroundColor: theme.chat.surfaceHover,
                      color: theme.chat.textPrimary,
                    },
                  }}
                >
                  <InfoOutlinedIcon fontSize="small" />
                  {activeRoom.isAdmin && pendingRequestsCount > 0 && (
                    <Box
                      sx={{
                        position: 'absolute',
                        top: 5,
                        right: 5,
                        width: 8,
                        height: 8,
                        borderRadius: '2px',
                        backgroundColor: theme.chat.accent,
                      }}
                    />
                  )}
                </IconButton>
              </Tooltip>
            )}

            {activeRoom && (
              <Tooltip title="Online users">
                <IconButton
                  size="small"
                  onClick={onToggleOnlineDrawer}
                  aria-label="Toggle online users"
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '4px',
                    color: theme.chat.textSecondary,
                    '&:hover': {
                      backgroundColor: theme.chat.surfaceHover,
                      color: theme.chat.textPrimary,
                    },
                  }}
                >
                  <PeopleOutlineRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}

            <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
              <IconButton
                size="small"
                onClick={toggleMode}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: '4px',
                  border: `1px solid ${theme.chat.border}`,
                  color: theme.chat.textSecondary,
                  '&:hover': {
                    backgroundColor: theme.chat.surfaceHover,
                    color: theme.chat.textPrimary,
                  },
                }}
              >
                {isDark ? (
                  <LightModeOutlinedIcon fontSize="small" />
                ) : (
                  <DarkModeOutlinedIcon fontSize="small" />
                )}
              </IconButton>
            </Tooltip>

            {activeRoom && (
              <Tooltip title="Chat options">
                <IconButton
                  size="small"
                  onClick={(e) => setHeaderMenuAnchor(e.currentTarget)}
                  aria-label="Chat options"
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '4px',
                    color: theme.chat.textSecondary,
                    '&:hover': {
                      backgroundColor: theme.chat.surfaceHover,
                      color: theme.chat.textPrimary,
                    },
                  }}
                >
                  <MoreVertRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Toolbar>

        {/* Inline Ongoing Call Banner */}
        {ongoingRoomCall && (
          <Box
            sx={{
              px: 2,
              py: 0.85,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
              backgroundColor: theme.chat.accentSoft,
              borderTop: `1px solid ${theme.chat.accentBorder}`,
            }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              {ongoingRoomCall.callType === 'video' ? (
                <VideocamRoundedIcon fontSize="small" sx={{ color: theme.chat.accent }} />
              ) : (
                <CallRoundedIcon fontSize="small" sx={{ color: theme.chat.accent }} />
              )}
              <Typography variant="body2" sx={{ fontWeight: 600, fontSize: '0.84rem' }}>
                Ongoing {ongoingRoomCall.callType || 'audio'} call (
                {ongoingRoomCall.participantCount ||
                  ongoingRoomCall.participants?.length ||
                  1}{' '}
                participant
                {(ongoingRoomCall.participantCount ||
                  ongoingRoomCall.participants?.length ||
                  1) === 1
                  ? ''
                  : 's'}
                )
              </Typography>
            </Stack>
            <Button
              size="small"
              variant="contained"
              onClick={() =>
                joinCall({
                  callId: ongoingRoomCall.callId,
                  roomId: activeRoomId,
                  callType: ongoingRoomCall.callType || 'audio',
                  roomMeta: {
                    roomName: activeRoom?.name,
                    isDirect: Boolean(activeRoom?.isDirect),
                  },
                })
              }
              sx={{ borderRadius: '4px', px: 1.5 }}
            >
              Join
            </Button>
          </Box>
        )}

        {/* Inline search-in-chat bar */}
        <Collapse in={Boolean(activeRoom && searchOpen)}>
          <Box
            sx={{
              px: { xs: 1.5, sm: 2 },
              py: 1,
              backgroundColor: theme.chat.panel,
              borderTop: `1px solid ${theme.chat.rowBorder}`,
              display: 'flex',
              alignItems: 'center',
              gap: 1,
            }}
          >
            <TextField
              fullWidth
              size="small"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search messages in this room..."
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon
                      fontSize="small"
                      sx={{ color: theme.chat.textSecondary }}
                    />
                  </InputAdornment>
                ),
                endAdornment: normalizedQuery ? (
                  <InputAdornment position="end">
                    <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
                      {visibleMessages.length} match
                      {visibleMessages.length === 1 ? '' : 'es'}
                    </Typography>
                  </InputAdornment>
                ) : null,
                sx: {
                  borderRadius: '4px',
                  backgroundColor: theme.chat.inputBg,
                  fontSize: '0.86rem',
                },
              }}
            />
            <IconButton
              size="small"
              aria-label="Close message search"
              onClick={() => {
                setSearchQuery('');
                setSearchOpen(false);
              }}
              sx={{
                width: 34,
                height: 34,
                borderRadius: '4px',
                border: `1px solid ${theme.chat.border}`,
                color: theme.chat.textSecondary,
              }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Box>
        </Collapse>
      </AppBar>

      {/* Empty state when no room is selected */}
      {!activeRoom ? (
        <Box
          className="chat-canvas-bg"
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            p: 3,
            textAlign: 'center',
          }}
        >
          <Box
            sx={{
              width: 56,
              height: 56,
              borderRadius: '4px',
              backgroundColor: theme.chat.panel,
              border: `1px solid ${theme.chat.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              mb: 2,
            }}
          >
            <ChatBubbleOutlineRoundedIcon sx={{ fontSize: 28, color: theme.chat.accent }} />
          </Box>
          <Typography variant="h6" sx={{ mb: 0.75 }}>
            Welcome to boomchat
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 360 }}>
            Select a group or start a direct message from the sidebar to begin chatting.
          </Typography>
        </Box>
      ) : (
        <>
          {/* Scrollable message feed */}
          <Box
            ref={feedRef}
            onScroll={handleScroll}
            className="chat-canvas-bg"
            sx={{
              flex: 1,
              overflowY: 'auto',
              px: { xs: 1.5, sm: 3 },
              py: 2,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {loadingHistory ? (
              <Box
                sx={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 1.5,
                }}
              >
                <CircularProgress size={22} color="primary" />
                <Typography variant="body2" color="text.secondary">
                  Loading messages...
                </Typography>
              </Box>
            ) : historyError ? (
              <Box sx={{ maxWidth: 480, mx: 'auto', my: 'auto', width: '100%' }}>
                <Alert severity="error" variant="outlined">
                  {historyError}
                </Alert>
              </Box>
            ) : visibleMessages.length === 0 ? (
              <Box
                sx={{
                  m: 'auto',
                  textAlign: 'center',
                  px: 3,
                  py: 2,
                  borderRadius: '4px',
                  backgroundColor: theme.chat.panel,
                  border: `1px solid ${theme.chat.border}`,
                }}
              >
                <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                  {normalizedQuery ? 'No matching messages' : 'No messages yet'}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {normalizedQuery
                    ? 'Try a different keyword or clear the search.'
                    : `Send the first message in ${activeRoom.name}.`}
                </Typography>
              </Box>
            ) : (
              groupedItems.map((item) => {
                if (item.type === 'date') {
                  return (
                    <Box
                      key={item.key}
                      sx={{ display: 'flex', justifyContent: 'center', my: 1.75 }}
                    >
                      <Chip
                        label={item.label}
                        size="small"
                        sx={{
                          borderRadius: '4px',
                          backgroundColor: theme.chat.dateChipBg,
                          color: theme.chat.textSecondary,
                          fontSize: '0.72rem',
                          fontWeight: 500,
                          border: `1px solid ${theme.chat.border}`,
                        }}
                      />
                    </Box>
                  );
                }

                const { message, isGrouped } = item;

                // Centered system notification pill
                if (message.type === 'system') {
                  return (
                    <Box
                      key={item.key}
                      sx={{ display: 'flex', justifyContent: 'center', my: 1, px: 2 }}
                    >
                      <Box
                        sx={{
                          maxWidth: '80%',
                          px: 1.5,
                          py: 0.5,
                          borderRadius: '999px',
                          backgroundColor: theme.chat.dateChipBg,
                          border: `1px solid ${theme.chat.border}`,
                          textAlign: 'center',
                        }}
                      >
                        <Typography
                          variant="caption"
                          sx={{
                            color: theme.chat.textSecondary,
                            fontSize: '0.73rem',
                            fontWeight: 500,
                          }}
                        >
                          {message.content}
                        </Typography>
                      </Box>
                    </Box>
                  );
                }

                // Centered call log pill
                if (message.type === 'call') {
                  const status = message.callInfo?.status || '';
                  const isMissed = status === 'missed' || status === 'declined';
                  const isVideo = message.callInfo?.callType === 'video';
                  const dur = formatCallDuration(message.callInfo?.durationSeconds);
                  return (
                    <Box
                      key={item.key}
                      sx={{ display: 'flex', justifyContent: 'center', my: 1, px: 2 }}
                    >
                      <Box
                        sx={{
                          px: 1.5,
                          py: 0.55,
                          borderRadius: '999px',
                          backgroundColor: theme.chat.dateChipBg,
                          border: `1px solid ${
                            isMissed ? theme.chat.danger : theme.chat.accentBorder
                          }`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.75,
                        }}
                      >
                        {isMissed ? (
                          <CallMissedRoundedIcon
                            sx={{ fontSize: 15, color: theme.chat.danger }}
                          />
                        ) : isVideo ? (
                          <VideocamRoundedIcon
                            sx={{ fontSize: 15, color: theme.chat.accent }}
                          />
                        ) : (
                          <CallRoundedIcon
                            sx={{ fontSize: 15, color: theme.chat.accent }}
                          />
                        )}
                        <Typography
                          variant="caption"
                          sx={{
                            fontSize: '0.74rem',
                            fontWeight: 500,
                            color: isMissed ? theme.chat.danger : theme.chat.textPrimary,
                          }}
                        >
                          {message.content ||
                            `${isVideo ? 'Video' : 'Audio'} call ${status}${
                              dur ? ` · ${dur}` : ''
                            }`}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ fontSize: '0.66rem' }}
                        >
                          {formatMessageTime(message.timestamp)}
                        </Typography>
                      </Box>
                    </Box>
                  );
                }

                const isOwn =
                  Boolean(currentUserId) && message.senderId === currentUserId;
                const senderColor = getAvatarColor(
                  message.senderName || message.senderId,
                  mode
                );
                const resolvedReply = message.replyTo
                  ? message.replyTo.isRefOnly
                    ? messageMap.get(message.replyTo.id) || null
                    : message.replyTo
                  : null;
                const mediaUrl = resolveMediaUrl(message.media?.url);
                const isHighlighted = highlightedMsgId === message.id;

                return (
                  <Box
                    key={item.key}
                    ref={(el) => {
                      if (el) msgRefs.current.set(message.id, el);
                      else msgRefs.current.delete(message.id);
                    }}
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: isOwn ? 'flex-end' : 'flex-start',
                      mt: isGrouped ? 0.45 : 1.15,
                    }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: isOwn ? 'flex-end' : 'flex-start',
                        alignItems: 'flex-start',
                        gap: 1,
                        width: '100%',
                        '&:hover .msg-action-bar': {
                          opacity: 1,
                        },
                      }}
                    >
                      {/* Incoming sender avatar */}
                      {!isOwn && (
                        <Box sx={{ width: 30, flexShrink: 0, mt: 0.1 }}>
                          {!isGrouped && (
                            <Avatar
                              variant="rounded"
                              sx={{
                                width: 28,
                                height: 28,
                                borderRadius: '4px',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                backgroundColor: senderColor,
                                color: theme.chat.avatarText,
                              }}
                            >
                              {getInitials(message.senderName)}
                            </Avatar>
                          )}
                        </Box>
                      )}

                      {/* Hover action bar (left of own bubbles) */}
                      {isOwn && !message.isDeletedForEveryone && message.hasServerId && (
                        <Stack
                          direction="row"
                          spacing={0.25}
                          className="msg-action-bar"
                          sx={{
                            opacity: { xs: 0.75, sm: 0 },
                            transition: 'opacity 140ms ease',
                            alignSelf: 'center',
                            backgroundColor: theme.chat.panel,
                            border: `1px solid ${theme.chat.border}`,
                            borderRadius: '4px',
                            p: 0.25,
                          }}
                        >
                          <Tooltip title="React">
                            <IconButton
                              size="small"
                              aria-label="React to message"
                              onClick={(e) => {
                                setReactAnchor(e.currentTarget);
                                setReactTargetMsg(message);
                              }}
                              sx={{ p: 0.4 }}
                            >
                              <InsertEmoticonOutlinedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Reply">
                            <IconButton
                              size="small"
                              aria-label="Reply to message"
                              onClick={() => {
                                setEditingMessage(null);
                                setReplyToMessage(message);
                              }}
                              sx={{ p: 0.4 }}
                            >
                              <ReplyRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                          {message.type === 'user' && (
                            <Tooltip title="Edit">
                              <IconButton
                                size="small"
                                aria-label="Edit message"
                                onClick={() => {
                                  setReplyToMessage(null);
                                  setEditingMessage(message);
                                }}
                                sx={{ p: 0.4 }}
                              >
                                <EditOutlinedIcon sx={{ fontSize: 15 }} />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Tooltip title="More">
                            <IconButton
                              size="small"
                              aria-label="Message options"
                              onClick={(e) => handleOpenDeleteMenu(e, message)}
                              sx={{ p: 0.4 }}
                            >
                              <MoreVertRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      )}

                      {/* Message Bubble */}
                      <Box
                        sx={{
                          position: 'relative',
                          maxWidth: { xs: '80%', sm: '66%', lg: '58%' },
                          minWidth: 104,
                          px: message.type === 'image' || message.type === 'video' ? 0.75 : 1.5,
                          py: message.type === 'image' || message.type === 'video' ? 0.75 : 0.85,
                          borderRadius: '4px',
                          backgroundColor: isOwn
                            ? theme.chat.bubbleOutgoing
                            : theme.chat.bubbleIncoming,
                          border: `1px solid ${
                            isHighlighted
                              ? theme.chat.accent
                              : isOwn
                              ? theme.chat.bubbleOutgoingBorder
                              : theme.chat.bubbleIncomingBorder
                          }`,
                          boxShadow: isHighlighted
                            ? `0 0 0 2px ${theme.chat.accentSoft}`
                            : theme.chat.bubbleShadow,
                          transition: 'border-color 200ms ease, box-shadow 200ms ease',
                          wordBreak: 'break-word',
                        }}
                      >
                        {!isGrouped && !activeRoom.isDirect && (
                          <Typography
                            variant="caption"
                            sx={{
                              display: 'block',
                              px: message.type === 'image' || message.type === 'video' ? 0.75 : 0,
                              fontWeight: 700,
                              fontSize: '0.74rem',
                              lineHeight: 1.25,
                              mb: 0.3,
                              color: isOwn ? theme.chat.bubbleOutgoingSender : senderColor,
                            }}
                          >
                            {isOwn ? `${user?.username || 'You'} (you)` : message.senderName}
                          </Typography>
                        )}

                        {/* Quoted reply preview */}
                        {resolvedReply && !message.isDeletedForEveryone && (
                          <Box
                            onClick={() => scrollToMessage(resolvedReply.id)}
                            sx={{
                              mb: 0.75,
                              px: 1,
                              py: 0.55,
                              mx: message.type === 'image' || message.type === 'video' ? 0.5 : 0,
                              borderRadius: '4px',
                              borderLeft: `3px solid ${theme.chat.accent}`,
                              backgroundColor: theme.chat.panel,
                              cursor: 'pointer',
                              opacity: 0.9,
                              '&:hover': { opacity: 1 },
                            }}
                          >
                            <Typography
                              variant="caption"
                              sx={{
                                display: 'block',
                                fontWeight: 700,
                                fontSize: '0.68rem',
                                color: theme.chat.accent,
                              }}
                            >
                              {resolvedReply.senderName || 'Message'}
                            </Typography>
                            <Typography
                              variant="caption"
                              noWrap
                              color="text.secondary"
                              sx={{ display: 'block', fontSize: '0.74rem' }}
                            >
                              {resolvedReply.content || `[${resolvedReply.type || 'media'}]`}
                            </Typography>
                          </Box>
                        )}

                        {/* Media payloads */}
                        {!message.isDeletedForEveryone && message.type === 'image' && mediaUrl && (
                          <Box
                            component="img"
                            src={mediaUrl}
                            alt={message.media?.fileName || 'Shared image'}
                            onClick={() =>
                              setLightboxImage({
                                url: mediaUrl,
                                fileName: message.media?.fileName || 'image',
                                caption: message.content,
                              })
                            }
                            sx={{
                              display: 'block',
                              maxWidth: 320,
                              width: '100%',
                              maxHeight: 320,
                              objectFit: 'cover',
                              borderRadius: '4px',
                              cursor: 'zoom-in',
                              mb: message.content ? 0.65 : 0.25,
                            }}
                          />
                        )}

                        {!message.isDeletedForEveryone && message.type === 'video' && mediaUrl && (
                          <Box
                            component="video"
                            src={mediaUrl}
                            controls
                            playsInline
                            sx={{
                              display: 'block',
                              maxWidth: 340,
                              width: '100%',
                              maxHeight: 300,
                              borderRadius: '4px',
                              mb: message.content ? 0.65 : 0.25,
                            }}
                          />
                        )}

                        {!message.isDeletedForEveryone && message.type === 'audio' && mediaUrl && (
                          <Box sx={{ mb: message.content ? 0.5 : 0.1 }}>
                            <VoiceMessagePlayer
                              src={mediaUrl}
                              durationHint={Number(message.media?.duration || 0)}
                              isOwn={isOwn}
                            />
                          </Box>
                        )}

                        {!message.isDeletedForEveryone && message.type === 'file' && mediaUrl && (
                          <Box
                            sx={{
                              p: 1,
                              mb: message.content ? 0.65 : 0.25,
                              borderRadius: '4px',
                              backgroundColor: theme.chat.panel,
                              border: `1px solid ${theme.chat.border}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 1.25,
                              minWidth: 210,
                            }}
                          >
                            <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                              <DescriptionOutlinedIcon
                                sx={{ color: theme.chat.accent, flexShrink: 0 }}
                              />
                              <Box sx={{ minWidth: 0 }}>
                                <Typography
                                  variant="body2"
                                  noWrap
                                  sx={{ fontWeight: 600, fontSize: '0.82rem' }}
                                >
                                  {message.media?.fileName || 'Document'}
                                </Typography>
                                {message.media?.fileSize > 0 && (
                                  <Typography variant="caption" color="text.secondary">
                                    {formatFileSize(message.media.fileSize)}
                                  </Typography>
                                )}
                              </Box>
                            </Stack>
                            <Tooltip title="Download file">
                              <IconButton
                                size="small"
                                component="a"
                                href={mediaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                download={message.media?.fileName || true}
                                aria-label="Download file"
                                sx={{ color: theme.chat.accent }}
                              >
                                <DownloadRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        )}

                        {/* Text / caption */}
                        {message.content && (
                          <Typography
                            variant="body2"
                            sx={{
                              px: message.type === 'image' || message.type === 'video' ? 0.75 : 0,
                              color: message.isDeletedForEveryone
                                ? theme.chat.textSecondary
                                : theme.chat.textPrimary,
                              fontStyle: message.isDeletedForEveryone ? 'italic' : 'normal',
                              whiteSpace: 'pre-wrap',
                              lineHeight: 1.45,
                              fontSize: '0.92rem',
                            }}
                          >
                            {message.isDeletedForEveryone
                              ? message.content
                              : renderMessageText(message.content, { isOwn, theme })}
                          </Typography>
                        )}

                        {/* Timestamp + edited + ticks */}
                        <Stack
                          direction="row"
                          spacing={0.5}
                          alignItems="center"
                          justifyContent="flex-end"
                          sx={{
                            mt: 0.25,
                            px: message.type === 'image' || message.type === 'video' ? 0.75 : 0,
                          }}
                        >
                          {message.isEdited && !message.isDeletedForEveryone && (
                            <Typography
                              variant="caption"
                              sx={{
                                fontSize: '0.64rem',
                                fontStyle: 'italic',
                                color: isOwn
                                  ? theme.chat.bubbleOutgoingTime
                                  : theme.chat.textSecondary,
                              }}
                            >
                              edited
                            </Typography>
                          )}
                          <Typography
                            variant="caption"
                            sx={{
                              fontSize: '0.67rem',
                              lineHeight: 1,
                              color: isOwn
                                ? theme.chat.bubbleOutgoingTime
                                : theme.chat.textSecondary,
                            }}
                          >
                            {formatMessageTime(message.timestamp)}
                          </Typography>
                          {isOwn && !message.isDeletedForEveryone && (
                            message.status === 'read' ? (
                              <DoneAllRoundedIcon
                                aria-label="Read"
                                sx={{ fontSize: 14, color: theme.chat.tickRead }}
                              />
                            ) : message.status === 'delivered' ? (
                              <DoneAllRoundedIcon
                                aria-label="Delivered"
                                sx={{ fontSize: 14, color: theme.chat.bubbleOutgoingTime }}
                              />
                            ) : (
                              <CheckRoundedIcon
                                aria-label="Sent"
                                sx={{ fontSize: 14, color: theme.chat.bubbleOutgoingTime }}
                              />
                            )
                          )}
                        </Stack>
                      </Box>

                      {/* Hover action bar (right of incoming bubbles) */}
                      {!isOwn && !message.isDeletedForEveryone && message.hasServerId && (
                        <Stack
                          direction="row"
                          spacing={0.25}
                          className="msg-action-bar"
                          sx={{
                            opacity: { xs: 0.75, sm: 0 },
                            transition: 'opacity 140ms ease',
                            alignSelf: 'center',
                            backgroundColor: theme.chat.panel,
                            border: `1px solid ${theme.chat.border}`,
                            borderRadius: '4px',
                            p: 0.25,
                          }}
                        >
                          <Tooltip title="React">
                            <IconButton
                              size="small"
                              aria-label="React to message"
                              onClick={(e) => {
                                setReactAnchor(e.currentTarget);
                                setReactTargetMsg(message);
                              }}
                              sx={{ p: 0.4 }}
                            >
                              <InsertEmoticonOutlinedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Reply">
                            <IconButton
                              size="small"
                              aria-label="Reply to message"
                              onClick={() => {
                                setEditingMessage(null);
                                setReplyToMessage(message);
                              }}
                              sx={{ p: 0.4 }}
                            >
                              <ReplyRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="More">
                            <IconButton
                              size="small"
                              aria-label="Message options"
                              onClick={(e) => handleOpenDeleteMenu(e, message)}
                              sx={{ p: 0.4 }}
                            >
                              <MoreVertRoundedIcon sx={{ fontSize: 15 }} />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      )}
                    </Box>

                    {/* Grouped Reaction Chips */}
                    {message.reactions.length > 0 && !message.isDeletedForEveryone && (
                      <Stack
                        direction="row"
                        spacing={0.5}
                        flexWrap="wrap"
                        sx={{
                          mt: 0.35,
                          pl: isOwn ? 0 : 4.75,
                        }}
                      >
                        {message.reactions.map((rx) => {
                          const reactedByMe =
                            currentUserId && rx.userIds.includes(currentUserId);
                          const names =
                            rx.users.length > 0
                              ? rx.users.map((u) => u.username || 'User').join(', ')
                              : `${rx.count} reaction${rx.count === 1 ? '' : 's'}`;
                          return (
                            <Tooltip key={rx.emoji} title={names}>
                              <Chip
                                size="small"
                                label={`${rx.emoji} ${rx.count}`}
                                onClick={() => handleToggleReaction(message.id, rx.emoji)}
                                sx={{
                                  height: 22,
                                  borderRadius: '999px',
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  backgroundColor: reactedByMe
                                    ? theme.chat.accentSoft
                                    : theme.chat.panel,
                                  border: `1px solid ${
                                    reactedByMe
                                      ? theme.chat.accentBorder
                                      : theme.chat.border
                                  }`,
                                  color: theme.chat.textPrimary,
                                }}
                              />
                            </Tooltip>
                          );
                        })}
                      </Stack>
                    )}
                  </Box>
                );
              })
            )}
            <div ref={bottomRef} />
          </Box>

          {/* Scroll to bottom button */}
          <Zoom in={showScrollBottom}>
            <Fab
              size="small"
              aria-label="Scroll to latest messages"
              onClick={() => scrollToBottom('smooth')}
              sx={{
                position: 'absolute',
                right: { xs: 16, sm: 24 },
                bottom: 98,
                borderRadius: '4px',
                backgroundColor: theme.chat.panel,
                color: hasNewBelow ? theme.chat.accent : theme.chat.textPrimary,
                border: `1px solid ${hasNewBelow ? theme.chat.accent : theme.chat.border}`,
                '&:hover': { backgroundColor: theme.chat.surfaceHover },
              }}
            >
              <KeyboardArrowDownRoundedIcon />
            </Fab>
          </Zoom>

          {/* Inline send / socket error banner */}
          {(sendError || socketError) && (
            <Box sx={{ px: { xs: 1.5, sm: 2 }, py: 0.75, backgroundColor: theme.chat.canvas }}>
              <Alert
                severity="error"
                variant="outlined"
                onClose={() => {
                  setSendError('');
                  clearSocketError();
                }}
                sx={{ py: 0.25, fontSize: '0.82rem' }}
              >
                {sendError || socketError}
              </Alert>
            </Box>
          )}

          {/* Typing indicator */}
          <Box sx={{ backgroundColor: theme.chat.canvas }}>
            <TypingIndicator typingUsers={typingUsers} />
          </Box>

          {/* Composer / Block / Admins-only guard */}
          {isBlockedByMe ? (
            <Box
              sx={{
                px: 2,
                py: 1.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 1.5,
                flexWrap: 'wrap',
                backgroundColor: theme.chat.surface,
                borderTop: `1px solid ${theme.chat.border}`,
              }}
            >
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.86rem' }}>
                You blocked this user. Unblock to send messages.
              </Typography>
              <Button
                size="small"
                variant="outlined"
                disabled={headerActionBusy}
                onClick={handleHeaderToggleBlock}
                sx={{ borderRadius: '4px' }}
              >
                {headerActionBusy ? 'Unblocking...' : 'Unblock'}
              </Button>
            </Box>
          ) : hasBlockedMe ? (
            <Box
              sx={{
                px: 2,
                py: 1.75,
                textAlign: 'center',
                backgroundColor: theme.chat.surface,
                borderTop: `1px solid ${theme.chat.border}`,
              }}
            >
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.86rem' }}>
                You cannot send messages to this user.
              </Typography>
            </Box>
          ) : isAdminsOnlyBlocked ? (
            <Box
              sx={{
                px: 2,
                py: 1.75,
                textAlign: 'center',
                backgroundColor: theme.chat.surface,
                borderTop: `1px solid ${theme.chat.border}`,
              }}
            >
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.86rem' }}>
                Only admins can send messages in this group.
              </Typography>
            </Box>
          ) : (
            <MessageInput
              roomId={activeRoomId}
              disabled={!isConnected}
              placeholder="Type a message"
              restoredDraft={restoredDraft}
              replyToMessage={replyToMessage}
              editingMessage={editingMessage}
              externalFile={externalFile}
              onClearReply={() => setReplyToMessage(null)}
              onCancelEdit={() => setEditingMessage(null)}
              onSaveEdit={handleSaveEdit}
              onSendMessage={handleSendMessage}
              onSendMedia={handleSendMedia}
              onSendVoice={handleSendVoice}
              onTyping={handleTyping}
            />
          )}

          {/* Quick Reaction Popover */}
          <Popover
            open={Boolean(reactAnchor && reactTargetMsg)}
            anchorEl={reactAnchor}
            onClose={() => {
              setReactAnchor(null);
              setReactTargetMsg(null);
            }}
            anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
            transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            PaperProps={{
              sx: {
                p: 0.5,
                display: 'flex',
                gap: 0.25,
                borderRadius: '4px',
                border: `1px solid ${theme.chat.border}`,
                backgroundColor: theme.chat.panel,
              },
            }}
          >
            {QUICK_REACTIONS.map((emoji) => (
              <IconButton
                key={emoji}
                size="small"
                onClick={() => {
                  handleToggleReaction(reactTargetMsg.id, emoji);
                  setReactAnchor(null);
                  setReactTargetMsg(null);
                }}
                sx={{ fontSize: '1.15rem', p: 0.6, borderRadius: '4px' }}
              >
                {emoji}
              </IconButton>
            ))}
          </Popover>

          {/* Header chat options menu */}
          <Menu
            anchorEl={headerMenuAnchor}
            open={Boolean(headerMenuAnchor && activeRoom)}
            onClose={() => setHeaderMenuAnchor(null)}
            PaperProps={{
              sx: {
                borderRadius: '4px',
                border: `1px solid ${theme.chat.border}`,
                backgroundColor: theme.chat.panel,
                minWidth: 200,
              },
            }}
          >
            <MenuItem
              onClick={() => handleHeaderClearChat('me')}
              sx={{ fontSize: '0.86rem', gap: 1 }}
            >
              <CleaningServicesOutlinedIcon
                fontSize="small"
                sx={{ color: theme.chat.textSecondary }}
              />
              Clear chat for me
            </MenuItem>
            {isGroupRoom && activeRoom?.isAdmin && (
              <MenuItem
                onClick={() => {
                  setHeaderMenuAnchor(null);
                  setConfirmClearAllOpen(true);
                }}
                sx={{ fontSize: '0.86rem', gap: 1, color: theme.chat.warning }}
              >
                <CleaningServicesOutlinedIcon fontSize="small" />
                Clear chat for everyone
              </MenuItem>
            )}
            {activeRoom?.isDirect && dmTargetUserId && (
              <MenuItem
                onClick={handleHeaderToggleBlock}
                sx={{
                  fontSize: '0.86rem',
                  gap: 1,
                  color: isBlockedByMe ? theme.chat.accent : theme.chat.danger,
                }}
              >
                <BlockOutlinedIcon fontSize="small" />
                {isBlockedByMe ? 'Unblock user' : 'Block user'}
              </MenuItem>
            )}
          </Menu>

          {/* Confirm Clear Chat for Everyone */}
          <Dialog
            open={confirmClearAllOpen}
            onClose={headerActionBusy ? undefined : () => setConfirmClearAllOpen(false)}
            maxWidth="xs"
            fullWidth
          >
            <DialogTitle sx={{ borderBottom: `1px solid ${theme.chat.border}` }}>
              Clear chat for everyone?
            </DialogTitle>
            <DialogContent sx={{ pt: '16px !important' }}>
              <Typography variant="body2" color="text.secondary">
                This will clear all messages in &ldquo;{activeRoom?.name}&rdquo; for
                every member and post a notice in the group.
              </Typography>
            </DialogContent>
            <DialogActions
              sx={{ px: 3, py: 2, borderTop: `1px solid ${theme.chat.border}` }}
            >
              <Button
                onClick={() => setConfirmClearAllOpen(false)}
                disabled={headerActionBusy}
                color="inherit"
              >
                Cancel
              </Button>
              <Button
                variant="contained"
                color="warning"
                disabled={headerActionBusy}
                onClick={() => handleHeaderClearChat('everyone')}
              >
                {headerActionBusy ? 'Clearing...' : 'Clear for everyone'}
              </Button>
            </DialogActions>
          </Dialog>

          {/* Message delete menu */}
          <Menu
            anchorEl={deleteMenuAnchor}
            open={Boolean(deleteMenuAnchor && selectedMessage)}
            onClose={handleCloseDeleteMenu}
            PaperProps={{
              sx: {
                borderRadius: '4px',
                border: `1px solid ${theme.chat.border}`,
                backgroundColor: theme.chat.panel,
                minWidth: 180,
              },
            }}
          >
            <MenuItem
              onClick={() => handleDeleteMessage('me')}
              sx={{ fontSize: '0.86rem', gap: 1 }}
            >
              <DeleteOutlineRoundedIcon
                fontSize="small"
                sx={{ color: theme.chat.textSecondary }}
              />
              Delete for me
            </MenuItem>
            {selectedMessage &&
              ((currentUserId && selectedMessage.senderId === currentUserId) ||
                (isGroupRoom && activeRoom?.isAdmin)) && (
                <MenuItem
                  onClick={() => handleDeleteMessage('everyone')}
                  sx={{ fontSize: '0.86rem', gap: 1, color: theme.chat.danger }}
                >
                  <DeleteOutlineRoundedIcon fontSize="small" />
                  Delete for everyone
                </MenuItem>
              )}
          </Menu>

          {/* Full-screen Image Lightbox */}
          <Dialog
            open={Boolean(lightboxImage)}
            onClose={() => setLightboxImage(null)}
            maxWidth="lg"
            PaperProps={{
              sx: {
                backgroundColor: theme.chat.panel,
                border: `1px solid ${theme.chat.border}`,
                borderRadius: '4px',
              },
            }}
          >
            <Box
              sx={{
                px: 2,
                py: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: `1px solid ${theme.chat.border}`,
              }}
            >
              <Typography variant="subtitle2" noWrap sx={{ maxWidth: 400 }}>
                {lightboxImage?.fileName || 'Image'}
              </Typography>
              <Stack direction="row" spacing={0.5}>
                {lightboxImage?.url && (
                  <IconButton
                    size="small"
                    component="a"
                    href={lightboxImage.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={lightboxImage.fileName || true}
                    aria-label="Download image"
                    sx={{ color: theme.chat.accent }}
                  >
                    <DownloadRoundedIcon fontSize="small" />
                  </IconButton>
                )}
                <IconButton
                  size="small"
                  onClick={() => setLightboxImage(null)}
                  aria-label="Close image preview"
                >
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Box>
            <DialogContent sx={{ p: 1.5, textAlign: 'center' }}>
              {lightboxImage?.url && (
                <Box
                  component="img"
                  src={lightboxImage.url}
                  alt={lightboxImage.fileName || 'Preview'}
                  sx={{
                    maxWidth: '85vw',
                    maxHeight: '78vh',
                    objectFit: 'contain',
                    display: 'block',
                    mx: 'auto',
                  }}
                />
              )}
              {lightboxImage?.caption && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  {lightboxImage.caption}
                </Typography>
              )}
            </DialogContent>
          </Dialog>
        </>
      )}
    </Box>
  );
}

export default ChatRoom;
