import React from 'react';
import { Box, Typography, useTheme } from '@mui/material';

function formatTypingLabel(typingUsers) {
  if (!typingUsers || typingUsers.length === 0) return '';
  if (typingUsers.length === 1) {
    return `${typingUsers[0].username} is typing...`;
  }
  if (typingUsers.length === 2) {
    return `${typingUsers[0].username} and ${typingUsers[1].username} are typing...`;
  }
  return `${typingUsers.length} people are typing...`;
}

function TypingIndicator({ typingUsers = [] }) {
  const theme = useTheme();
  const label = formatTypingLabel(typingUsers);

  return (
    <Box
      aria-live="polite"
      sx={{
        minHeight: 26,
        px: { xs: 2, sm: 3 },
        py: 0.4,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        opacity: label ? 1 : 0,
        transition: 'opacity 180ms ease',
      }}
    >
      {label && (
        <>
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              px: 0.85,
              py: 0.55,
              borderRadius: '4px',
              backgroundColor: theme.chat.typingBg,
              border: `1px solid ${theme.chat.border}`,
            }}
          >
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </Box>
          <Typography
            variant="caption"
            sx={{
              color: theme.chat.accent,
              fontWeight: 500,
              fontStyle: 'italic',
            }}
          >
            {label}
          </Typography>
        </>
      )}
    </Box>
  );
}

export default TypingIndicator;
