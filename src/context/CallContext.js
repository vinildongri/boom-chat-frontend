import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import apiClient from '../api/apiClient';
import {
  playCallEndSound,
  startIncomingRingtone,
  startOutgoingRingback,
  stopAllCallSounds,
} from '../utils/sounds';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';

const CallContext = createContext(null);

const FALLBACK_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function getUserId(entity) {
  if (!entity) return '';
  if (typeof entity === 'string') return entity;
  return String(entity._id || entity.id || entity.userId || '');
}

export function CallProvider({ children }) {
  const { user } = useAuth();
  const { socket } = useSocket();

  const currentUserId = user?.id ? String(user.id) : '';

  const [incomingCall, setIncomingCall] = useState(null);
  const [activeCall, setActiveCall] = useState(null);
  const [callPhase, setCallPhase] = useState('idle'); // 'idle' | 'calling' | 'connecting' | 'active'
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [peerMediaState, setPeerMediaState] = useState({});
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenStream, setScreenStream] = useState(null);
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [callNotice, setCallNotice] = useState(null);

  const peersRef = useRef(new Map()); // userId -> RTCPeerConnection
  const pendingIceRef = useRef(new Map()); // userId -> RTCIceCandidateInit[]
  const iceServersRef = useRef(FALLBACK_ICE_SERVERS);
  const localStreamRef = useRef(null);
  const cameraTrackRef = useRef(null);
  const screenStreamRef = useRef(null);
  const activeCallRef = useRef(null);
  const currentUserIdRef = useRef(currentUserId);
  const socketRef = useRef(socket);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  // Call duration timer runs once >= 2 participants are connected.
  const participantCount = activeCall?.participants?.length || 0;
  useEffect(() => {
    if (!activeCall || participantCount < 2) {
      setCallDurationSeconds(0);
      return undefined;
    }
    const interval = setInterval(() => {
      setCallDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeCall, participantCount]);

  const showCallNotice = useCallback((message, severity = 'info') => {
    setCallNotice({ message, severity, id: Date.now() });
  }, []);

  const clearCallNotice = useCallback(() => {
    setCallNotice(null);
  }, []);

  const closePeer = useCallback((userId) => {
    const id = String(userId);
    const pc = peersRef.current.get(id);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // Ignore close errors
      }
      peersRef.current.delete(id);
    }
    pendingIceRef.current.delete(id);
    setRemoteStreams((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setPeerMediaState((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const cleanupMediaAndPeers = useCallback(() => {
    stopAllCallSounds();
    peersRef.current.forEach((pc) => {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // Ignore close errors
      }
    });
    peersRef.current.clear();
    pendingIceRef.current.clear();

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    if (cameraTrackRef.current) {
      cameraTrackRef.current.stop();
      cameraTrackRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    setLocalStream(null);
    setRemoteStreams({});
    setPeerMediaState({});
    setIsMuted(false);
    setIsVideoOff(false);
    setIsScreenSharing(false);
    setCallDurationSeconds(0);
    setActiveCall(null);
    setCallPhase('idle');
    activeCallRef.current = null;
  }, []);

  const fetchIceServers = useCallback(async () => {
    try {
      const data = await apiClient.get('/rooms/call/ice-servers');
      const payload = data?.data || data;
      if (Array.isArray(payload?.iceServers) && payload.iceServers.length > 0) {
        iceServersRef.current = payload.iceServers;
      }
    } catch {
      iceServersRef.current = FALLBACK_ICE_SERVERS;
    }
  }, []);

  const acquireLocalMedia = useCallback(async (callType = 'audio') => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Your browser does not support audio/video calling.');
    }

    const wantVideo = callType === 'video';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: wantVideo,
      });
      localStreamRef.current = stream;
      cameraTrackRef.current = stream.getVideoTracks()[0] || null;
      setLocalStream(stream);
      setIsMuted(false);
      setIsVideoOff(!wantVideo || stream.getVideoTracks().length === 0);
      return stream;
    } catch (err) {
      if (wantVideo) {
        // Fallback to audio-only if camera permission/device is unavailable
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
        localStreamRef.current = audioStream;
        cameraTrackRef.current = null;
        setLocalStream(audioStream);
        setIsMuted(false);
        setIsVideoOff(true);
        showCallNotice('Camera unavailable — joined with audio only.', 'warning');
        return audioStream;
      }
      throw new Error('Could not access microphone. Please check browser permissions.');
    }
  }, [showCallNotice]);

  const flushPendingIce = useCallback(async (peerUserId, pc) => {
    const queue = pendingIceRef.current.get(peerUserId);
    if (!queue || queue.length === 0) return;
    pendingIceRef.current.delete(peerUserId);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidate errors
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerUserId, callId) => {
      const id = String(peerUserId);
      const existing = peersRef.current.get(id);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });

      // Attach local audio/video tracks
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current && socketRef.current.connected) {
          socketRef.current.emit('call:iceCandidate', {
            callId,
            targetUserId: id,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStreams((prev) => ({
            ...prev,
            [id]: stream,
          }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setCallPhase('active');
        }
      };

      peersRef.current.set(id, pc);
      return pc;
    },
    []
  );

  const sendOfferToPeer = useCallback(
    async (peerUserId, callId) => {
      const id = String(peerUserId);
      if (!id || id === currentUserIdRef.current) return;
      const pc = createPeerConnection(id, callId);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (socketRef.current && socketRef.current.connected) {
          socketRef.current.emit('call:offer', {
            callId,
            targetUserId: id,
            offer,
          });
        }
      } catch {
        // Ignore offer errors during rapid hangup
      }
    },
    [createPeerConnection]
  );

  const joinCall = useCallback(
    async ({ callId, roomId, callType = 'audio', roomMeta = {} }) => {
      if (!socketRef.current || !socketRef.current.connected) {
        showCallNotice('Not connected to server.', 'error');
        return;
      }

      setIncomingCall(null);
      setCallPhase('connecting');

      try {
        await fetchIceServers();
        await acquireLocalMedia(callType);

        socketRef.current.emit(
          'call:join',
          callId ? { callId } : { roomId },
          async (ack) => {
            if (!ack?.ok || !ack?.call) {
              cleanupMediaAndPeers();
              showCallNotice(ack?.error || 'Could not join call.', 'error');
              return;
            }
            const joinedCall = {
              ...roomMeta,
              ...ack.call,
            };
            setActiveCall(joinedCall);
            activeCallRef.current = joinedCall;

            const existing = Array.isArray(ack.existingParticipants)
              ? ack.existingParticipants
              : [];
            const otherIds = existing
              .map((p) => getUserId(p))
              .filter((id) => id && id !== currentUserIdRef.current);

            setCallPhase(otherIds.length > 0 ? 'active' : 'calling');

            for (const peerId of otherIds) {
              await sendOfferToPeer(peerId, joinedCall.callId);
            }
          }
        );
      } catch (err) {
        cleanupMediaAndPeers();
        showCallNotice(err?.message || 'Could not start media devices.', 'error');
      }
    },
    [fetchIceServers, acquireLocalMedia, cleanupMediaAndPeers, sendOfferToPeer, showCallNotice]
  );

  const startCall = useCallback(
    async (roomId, callType = 'audio', roomMeta = {}) => {
      if (!socketRef.current || !socketRef.current.connected || !roomId) {
        showCallNotice('Not connected to server.', 'error');
        return;
      }
      if (activeCallRef.current) {
        showCallNotice('You are already in a call.', 'warning');
        return;
      }

      setCallPhase('calling');
      try {
        await fetchIceServers();
        await acquireLocalMedia(callType);

        socketRef.current.emit(
          'call:start',
          { roomId: String(roomId), callType },
          async (ack) => {
            if (!ack?.ok || !ack?.call) {
              cleanupMediaAndPeers();
              showCallNotice(ack?.error || 'Could not start call.', 'error');
              return;
            }

            if (ack.alreadyActive) {
              // Room already has an ongoing call -> join it seamlessly
              socketRef.current.emit(
                'call:join',
                { callId: ack.call.callId },
                async (joinAck) => {
                  if (!joinAck?.ok || !joinAck?.call) {
                    cleanupMediaAndPeers();
                    showCallNotice(joinAck?.error || 'Could not join ongoing call.', 'error');
                    return;
                  }
                  const joinedCall = { ...roomMeta, ...joinAck.call };
                  setActiveCall(joinedCall);
                  activeCallRef.current = joinedCall;
                  const existing = Array.isArray(joinAck.existingParticipants)
                    ? joinAck.existingParticipants
                    : [];
                  const otherIds = existing
                    .map((p) => getUserId(p))
                    .filter((id) => id && id !== currentUserIdRef.current);
                  setCallPhase(otherIds.length > 0 ? 'active' : 'calling');
                  for (const peerId of otherIds) {
                    await sendOfferToPeer(peerId, joinedCall.callId);
                  }
                }
              );
              return;
            }

            const startedCall = { ...roomMeta, ...ack.call };
            setActiveCall(startedCall);
            activeCallRef.current = startedCall;
            setCallPhase('calling');
            startOutgoingRingback();
          }
        );
      } catch (err) {
        cleanupMediaAndPeers();
        showCallNotice(err?.message || 'Could not access camera/microphone.', 'error');
      }
    },
    [fetchIceServers, acquireLocalMedia, cleanupMediaAndPeers, sendOfferToPeer, showCallNotice]
  );

  const acceptIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    stopAllCallSounds();
    joinCall({
      callId: incomingCall.callId,
      roomId: incomingCall.roomId,
      callType: incomingCall.callType,
      roomMeta: {
        roomName: incomingCall.roomName,
        isDirect: incomingCall.isDirect,
      },
    });
  }, [incomingCall, joinCall]);

  const declineIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    stopAllCallSounds();
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('call:decline', { callId: incomingCall.callId });
    }
    setIncomingCall(null);
  }, [incomingCall]);

  const leaveCall = useCallback(() => {
    stopAllCallSounds();
    const callId = activeCallRef.current?.callId;
    if (callId && socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('call:leave', { callId });
    }
    cleanupMediaAndPeers();
  }, [cleanupMediaAndPeers]);

  const emitMediaState = useCallback((patch) => {
    const callId = activeCallRef.current?.callId;
    if (!callId || !socketRef.current || !socketRef.current.connected) return;
    socketRef.current.emit('call:mediaState', {
      callId,
      ...patch,
    });
  }, []);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
    emitMediaState({ isMuted: nextMuted });
  }, [isMuted, emitMediaState]);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) return;
    const nextVideoOff = !isVideoOff;
    videoTracks.forEach((track) => {
      track.enabled = !nextVideoOff;
    });
    setIsVideoOff(nextVideoOff);
    emitMediaState({ isVideoOff: nextVideoOff });
  }, [isVideoOff, emitMediaState]);

  const stopScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    const camTrack = cameraTrackRef.current;
    peersRef.current.forEach((pc) => {
      const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (videoSender) {
        videoSender.replaceTrack(camTrack || null).catch(() => {});
      }
    });
    setIsScreenSharing(false);
    emitMediaState({ isScreenSharing: false });
  }, [emitMediaState]);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showCallNotice('Screen sharing is not supported in this browser.', 'warning');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      setScreenStream(displayStream);
      peersRef.current.forEach((pc) => {
        const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
        if (videoSender) {
          videoSender.replaceTrack(screenTrack).catch(() => {});
        } else if (localStreamRef.current) {
          pc.addTrack(screenTrack, localStreamRef.current);
        }
      });

      screenTrack.onended = () => {
        stopScreenShare();
      };

      setIsScreenSharing(true);
      emitMediaState({ isScreenSharing: true });
    } catch {
      // User cancelled screen share prompt
    }
  }, [isScreenSharing, stopScreenShare, emitMediaState, showCallNotice]);

  // Register WebRTC & call signaling Socket.io listeners
  useEffect(() => {
    if (!socket) return undefined;

    const handleIncoming = (payload) => {
      if (!payload?.callId) return;
      if (activeCallRef.current) return; // Already in a call
      setIncomingCall(payload);
      startIncomingRingtone();

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          const callerName = payload.caller?.username || 'Someone';
          const typeLabel = payload.callType === 'video' ? 'video' : 'audio';
          const notif = new Notification(`Incoming ${typeLabel} call from ${callerName}`, {
            body: payload.isDirect
              ? 'Click to return to BoomChat and answer.'
              : `In ${payload.roomName || 'group'}`,
            tag: `call-${payload.callId}`,
            requireInteraction: true,
          });
          notif.onclick = () => {
            window.focus();
            notif.close();
          };
        } catch {
          // Ignore browser Notification failures
        }
      }
    };

    const handleOffer = async (payload) => {
      const { callId, fromUserId, offer } = payload || {};
      if (!callId || !fromUserId || !offer) return;
      const pc = createPeerConnection(fromUserId, callId);
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingIce(String(fromUserId), pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('call:answer', {
          callId,
          targetUserId: String(fromUserId),
          answer,
        });
      } catch {
        // Ignore offer/answer race errors
      }
    };

    const handleAnswer = async (payload) => {
      const { fromUserId, answer } = payload || {};
      if (!fromUserId || !answer) return;
      const pc = peersRef.current.get(String(fromUserId));
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await flushPendingIce(String(fromUserId), pc);
      } catch {
        // Ignore answer race errors
      }
    };

    const handleIceCandidate = async (payload) => {
      const { fromUserId, candidate } = payload || {};
      if (!fromUserId || !candidate) return;
      const id = String(fromUserId);
      const pc = peersRef.current.get(id);
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore invalid candidate
        }
      } else {
        const list = pendingIceRef.current.get(id) || [];
        list.push(candidate);
        pendingIceRef.current.set(id, list);
      }
    };

    const handleParticipantJoined = (payload) => {
      const { callId, participants } = payload || {};
      if (!activeCallRef.current || activeCallRef.current.callId !== callId) return;
      setActiveCall((prev) =>
        prev ? { ...prev, participants: participants || prev.participants } : prev
      );
      if (Array.isArray(participants) && participants.length >= 2) {
        stopAllCallSounds();
        setCallPhase('active');
      }
    };

    const handleParticipantLeft = (payload) => {
      const { callId, userId, participants } = payload || {};
      if (!activeCallRef.current || activeCallRef.current.callId !== callId) return;
      if (userId) closePeer(userId);
      setActiveCall((prev) =>
        prev ? { ...prev, participants: participants || prev.participants } : prev
      );
    };

    const handleMediaStateUpdated = (payload) => {
      const { callId, userId, isMuted: m, isVideoOff: v, isScreenSharing: s } = payload || {};
      if (!activeCallRef.current || activeCallRef.current.callId !== callId || !userId) return;
      setPeerMediaState((prev) => ({
        ...prev,
        [String(userId)]: {
          ...(prev[String(userId)] || {}),
          ...(typeof m === 'boolean' ? { isMuted: m } : {}),
          ...(typeof v === 'boolean' ? { isVideoOff: v } : {}),
          ...(typeof s === 'boolean' ? { isScreenSharing: s } : {}),
        },
      }));
    };

    const handleCallDeclined = (payload) => {
      if (incomingCall && incomingCall.callId === payload?.callId) {
        stopAllCallSounds();
        setIncomingCall(null);
      }
      if (activeCallRef.current && activeCallRef.current.callId === payload?.callId) {
        if (activeCallRef.current.isDirect) {
          cleanupMediaAndPeers();
          playCallEndSound();
          showCallNotice('Call declined.', 'info');
        }
      }
    };

    const handleCallEnded = (payload) => {
      if (incomingCall && incomingCall.callId === payload?.callId) {
        stopAllCallSounds();
        setIncomingCall(null);
      }
      if (activeCallRef.current && activeCallRef.current.callId === payload?.callId) {
        cleanupMediaAndPeers();
        playCallEndSound();
        const reason = payload?.reason;
        showCallNotice(
          reason === 'missed'
            ? 'No answer — call ended.'
            : reason === 'declined'
            ? 'Call declined.'
            : 'Call ended.',
          'info'
        );
      }
    };

    socket.on('call:incoming', handleIncoming);
    socket.on('call:offer', handleOffer);
    socket.on('call:answer', handleAnswer);
    socket.on('call:iceCandidate', handleIceCandidate);
    socket.on('call:participantJoined', handleParticipantJoined);
    socket.on('call:participantLeft', handleParticipantLeft);
    socket.on('call:mediaStateUpdated', handleMediaStateUpdated);
    socket.on('call:declined', handleCallDeclined);
    socket.on('call:ended', handleCallEnded);

    return () => {
      socket.off('call:incoming', handleIncoming);
      socket.off('call:offer', handleOffer);
      socket.off('call:answer', handleAnswer);
      socket.off('call:iceCandidate', handleIceCandidate);
      socket.off('call:participantJoined', handleParticipantJoined);
      socket.off('call:participantLeft', handleParticipantLeft);
      socket.off('call:mediaStateUpdated', handleMediaStateUpdated);
      socket.off('call:declined', handleCallDeclined);
      socket.off('call:ended', handleCallEnded);
    };
  }, [
    socket,
    incomingCall,
    createPeerConnection,
    flushPendingIce,
    closePeer,
    cleanupMediaAndPeers,
    showCallNotice,
  ]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      cleanupMediaAndPeers();
    };
  }, [cleanupMediaAndPeers]);

  const value = useMemo(
    () => ({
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
      startCall,
      joinCall,
      acceptIncomingCall,
      declineIncomingCall,
      leaveCall,
      toggleMute,
      toggleVideo,
      toggleScreenShare,
    }),
    [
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
      startCall,
      joinCall,
      acceptIncomingCall,
      declineIncomingCall,
      leaveCall,
      toggleMute,
      toggleVideo,
      toggleScreenShare,
    ]
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCall must be used within a CallProvider.');
  }
  return ctx;
}
