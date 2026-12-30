import React, { useEffect, useRef, useState } from 'react';
import { Box, IconButton, Slider, Typography, useTheme } from '@mui/material';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';

// Shared module-level registry ensures only one voice note plays at a time.
let currentlyPlayingAudio = null;

function formatAudioTime(seconds) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function VoiceMessagePlayer({ src, durationHint = 0, isOwn = false }) {
  const theme = useTheme();
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    Number.isFinite(durationHint) && durationHint > 0 ? durationHint : 0
  );

  useEffect(() => {
    if (Number.isFinite(durationHint) && durationHint > 0) {
      setDuration((prev) => (prev > 0 ? prev : durationHint));
    }
  }, [durationHint]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => {
      setIsPlaying(false);
      if (currentlyPlayingAudio === audio) {
        currentlyPlayingAudio = null;
      }
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      if (currentlyPlayingAudio === audio) {
        currentlyPlayingAudio = null;
      }
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.pause();
      if (currentlyPlayingAudio === audio) {
        currentlyPlayingAudio = null;
      }
    };
  }, [src]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      audio.pause();
      return;
    }

    if (currentlyPlayingAudio && currentlyPlayingAudio !== audio) {
      currentlyPlayingAudio.pause();
    }
    currentlyPlayingAudio = audio;

    try {
      await audio.play();
    } catch {
      if (currentlyPlayingAudio === audio) {
        currentlyPlayingAudio = null;
      }
      setIsPlaying(false);
    }
  };

  const handleSeek = (_event, value) => {
    const audio = audioRef.current;
    const nextTime = Array.isArray(value) ? value[0] : value;
    setCurrentTime(nextTime);
    if (audio && Number.isFinite(nextTime)) {
      audio.currentTime = nextTime;
    }
  };

  const maxDuration = duration > 0 ? duration : 1;
  const displayTime = isPlaying || currentTime > 0 ? currentTime : duration;
  const accentColor = isOwn ? theme.chat.bubbleOutgoingSender : theme.chat.accent;
  const secondaryTextColor = isOwn
    ? theme.chat.bubbleOutgoingTime
    : theme.chat.textSecondary;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minWidth: 230,
        maxWidth: 300,
        py: 0.25,
      }}
    >
      <audio ref={audioRef} src={src} preload="metadata" />

      <IconButton
        size="small"
        onClick={handleTogglePlay}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
        sx={{
          width: 34,
          height: 34,
          flexShrink: 0,
          backgroundColor: accentColor,
          color: theme.chat.panel,
          '&:hover': {
            backgroundColor: accentColor,
            opacity: 0.88,
          },
        }}
      >
        {isPlaying ? (
          <PauseRoundedIcon fontSize="small" />
        ) : (
          <PlayArrowRoundedIcon fontSize="small" />
        )}
      </IconButton>

      <Box sx={{ flex: 1, minWidth: 120, display: 'flex', flexDirection: 'column' }}>
        <Slider
          size="small"
          min={0}
          max={maxDuration}
          step={0.1}
          value={Math.min(currentTime, maxDuration)}
          onChange={handleSeek}
          disabled={duration <= 0}
          aria-label="Voice message seek bar"
          sx={{
            py: 0.75,
            color: accentColor,
            '& .MuiSlider-thumb': {
              width: 11,
              height: 11,
            },
            '& .MuiSlider-rail': {
              opacity: 0.35,
            },
          }}
        />
        <Typography
          variant="caption"
          sx={{
            fontSize: '0.66rem',
            lineHeight: 1,
            color: secondaryTextColor,
            fontVariantNumeric: 'tabular-nums',
            mt: -0.25,
          }}
        >
          {formatAudioTime(displayTime)}
        </Typography>
      </Box>
    </Box>
  );
}

export default VoiceMessagePlayer;
