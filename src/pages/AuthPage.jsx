import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  IconButton,
  InputAdornment,
  Link,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { getApiErrorMessage } from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import { useThemeMode } from '../context/ThemeModeContext';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_PATTERN = /^\d{6}$/;
const RESEND_COOLDOWN_SECONDS = 60;

function FieldLabel({ htmlFor, children, rightAdornment = null }) {
  const theme = useTheme();
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        mb: 0.75,
      }}
    >
      <Typography
        component="label"
        htmlFor={htmlFor}
        variant="body2"
        sx={{
          fontWeight: 600,
          fontSize: '0.82rem',
          color: theme.chat.textPrimary,
        }}
      >
        {children}
      </Typography>
      {rightAdornment}
    </Box>
  );
}

function AuthPage() {
  const theme = useTheme();
  const { isDark, toggleMode } = useThemeMode();
  const navigate = useNavigate();
  const {
    login,
    signup,
    verifyOtp,
    resendOtp,
    forgotPassword,
    verifyResetOtp,
    resetPassword,
  } = useAuth();

  // Views: 'login' | 'register' | 'verify-otp' | 'forgot-password' | 'reset-password'
  const [view, setView] = useState('login');
  const [resetStep, setResetStep] = useState(1); // 1 = verify OTP, 2 = new password
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [unverifiedEmail, setUnverifiedEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // OTP / Reset shared fields
  const [targetEmail, setTargetEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Resend OTP countdown timer
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const clearFeedback = () => {
    setError('');
    setNotice('');
    setUnverifiedEmail('');
  };

  const goToView = (nextView, options = {}) => {
    setView(nextView);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError(options.error || '');
    setNotice(options.notice || '');
    setUnverifiedEmail('');
    if (options.email !== undefined) {
      setTargetEmail(options.email);
    }
    if (options.resetOtp) {
      setOtp('');
    }
    if (options.resetStep) {
      setResetStep(options.resetStep);
    }
    if (options.startCooldown) {
      setCooldown(options.cooldownSeconds || RESEND_COOLDOWN_SECONDS);
    }
  };

  const handleOtpChange = (value) => {
    const digitsOnly = value.replace(/\D/g, '').slice(0, 6);
    setOtp(digitsOnly);
    if (error) setError('');
  };

  // --- Handlers ---

  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();

    if (!identifier.trim()) {
      setError('Enter your email or username.');
      return;
    }
    if (!loginPassword) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await login({
        identifier: identifier.trim(),
        password: loginPassword,
      });
      navigate('/chat', { replace: true });
    } catch (err) {
      if (err?.status === 403 && err?.data?.requiresVerification) {
        const prefillEmail = err.data.email || (EMAIL_PATTERN.test(identifier.trim()) ? identifier.trim() : '');
        goToView('verify-otp', {
          email: prefillEmail,
          resetOtp: true,
          notice:
            err.data.message ||
            'Please verify your email address before signing in. Enter your 6-digit OTP below.',
        });
        return;
      }
      setError(getApiErrorMessage(err, 'Invalid credentials. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();

    const trimmedEmail = regEmail.trim();
    const trimmedUsername = regUsername.trim();

    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!trimmedUsername) {
      setError('Please enter a username.');
      return;
    }
    if (trimmedUsername.length < 2 || trimmedUsername.length > 30) {
      setError('Username must be between 2 and 30 characters.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await signup({
        email: trimmedEmail,
        username: trimmedUsername,
        password: regPassword,
      });
      const emailToVerify = data?.email || trimmedEmail;
      goToView('verify-otp', {
        email: emailToVerify,
        resetOtp: true,
        notice:
          data?.message ||
          `We sent a 6-digit verification OTP to ${emailToVerify}.`,
        startCooldown: true,
      });
    } catch (err) {
      const message = getApiErrorMessage(err, 'Could not create account. Please try again.');
      setError(message);

      if (
        err?.status === 409 &&
        (err?.data?.requiresVerification || /not\s*verified|unverified/i.test(message))
      ) {
        setUnverifiedEmail(err?.data?.email || trimmedEmail);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyExistingAndResend = async () => {
    const email = unverifiedEmail || regEmail.trim();
    if (!email) return;

    setResending(true);
    setError('');
    try {
      const data = await resendOtp({ email });
      goToView('verify-otp', {
        email,
        resetOtp: true,
        notice:
          data?.message ||
          `A new 6-digit verification OTP has been sent to ${email}.`,
        startCooldown: true,
      });
    } catch (err) {
      const retryAfter = Number(err?.data?.retryAfterSeconds) || 0;
      goToView('verify-otp', {
        email,
        resetOtp: true,
        error: getApiErrorMessage(err, 'Enter the OTP sent to your email.'),
        startCooldown: retryAfter > 0,
        cooldownSeconds: retryAfter,
      });
    } finally {
      setResending(false);
    }
  };

  const handleVerifyEmailOtpSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();

    const email = targetEmail.trim();
    if (!email || !EMAIL_PATTERN.test(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!OTP_PATTERN.test(otp)) {
      setError('Enter the 6-digit verification code.');
      return;
    }

    setSubmitting(true);
    try {
      await verifyOtp({ email, otp });
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Invalid or expired OTP. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerificationOtp = async () => {
    const email = targetEmail.trim();
    if (!email || cooldown > 0 || resending) return;

    setResending(true);
    clearFeedback();
    try {
      const data = await resendOtp({ email });
      setNotice(data?.message || `A new 6-digit OTP has been sent to ${email}.`);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      const retryAfter = Number(err?.data?.retryAfterSeconds) || 0;
      if (retryAfter > 0) {
        setCooldown(retryAfter);
      }
      setError(getApiErrorMessage(err, 'Could not resend OTP right now.'));
    } finally {
      setResending(false);
    }
  };

  const handleForgotPasswordSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();

    const email = targetEmail.trim();
    if (!email || !EMAIL_PATTERN.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await forgotPassword({ email });
      goToView('reset-password', {
        email,
        resetOtp: true,
        resetStep: 1,
        notice:
          data?.message ||
          'If an account with that email exists, a 6-digit password reset OTP has been sent.',
        startCooldown: true,
      });
    } catch (err) {
      const retryAfter = Number(err?.data?.retryAfterSeconds) || 0;
      if (retryAfter > 0) {
        setCooldown(retryAfter);
      }
      setError(getApiErrorMessage(err, 'Could not send password reset OTP.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendResetOtp = async () => {
    const email = targetEmail.trim();
    if (!email || cooldown > 0 || resending) return;

    setResending(true);
    clearFeedback();
    try {
      const data = await forgotPassword({ email });
      setNotice(data?.message || 'A new password reset OTP has been sent.');
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      const retryAfter = Number(err?.data?.retryAfterSeconds) || 0;
      if (retryAfter > 0) {
        setCooldown(retryAfter);
      }
      setError(getApiErrorMessage(err, 'Could not resend password reset OTP.'));
    } finally {
      setResending(false);
    }
  };

  const handleVerifyResetOtpSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();

    const email = targetEmail.trim();
    if (!OTP_PATTERN.test(otp)) {
      setError('Enter the 6-digit password reset code.');
      return;
    }

    setSubmitting(true);
    try {
      await verifyResetOtp({ email, otp });
      setResetStep(2);
      setNotice('OTP verified. Choose a new password below.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Invalid or expired reset OTP.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (event) => {
    event.preventDefault();
    clearFeedback();

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await resetPassword({
        email: targetEmail.trim(),
        otp,
        newPassword,
      });
      setNewPassword('');
      setConfirmPassword('');
      setOtp('');
      setLoginPassword('');
      goToView('login', {
        notice:
          data?.message ||
          'Password reset successfully. Please sign in with your new password.',
      });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not reset password. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const inputSx = {
    '& .MuiOutlinedInput-root': {
      borderRadius: '4px',
      backgroundColor: theme.chat.inputBg,
      fontSize: '0.92rem',
    },
    '& .MuiOutlinedInput-input': {
      py: 1.15,
      px: 1.5,
    },
  };

  const otpInputSx = {
    ...inputSx,
    '& .MuiOutlinedInput-input': {
      py: 1.25,
      px: 1.5,
      textAlign: 'center',
      letterSpacing: '0.35em',
      fontWeight: 700,
      fontSize: '1.15rem',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    },
  };

  const primaryButtonSx = {
    mt: 0.75,
    py: 1.15,
    borderRadius: '4px',
    backgroundColor: theme.chat.authButtonBg,
    color: theme.chat.authButtonText,
    '&:hover': {
      backgroundColor: theme.chat.authButtonHover,
    },
  };

  const renderPasswordToggle = (visible, onToggle, label) => (
    <InputAdornment position="end">
      <IconButton
        size="small"
        onClick={onToggle}
        aria-label={visible ? `Hide ${label}` : `Show ${label}`}
        edge="end"
        sx={{ color: theme.chat.textSecondary }}
      >
        {visible ? (
          <VisibilityOffOutlinedIcon fontSize="small" />
        ) : (
          <VisibilityOutlinedIcon fontSize="small" />
        )}
      </IconButton>
    </InputAdornment>
  );

  const headingByView = {
    login: 'Sign in',
    register: 'Create account',
    'verify-otp': 'Verify your email',
    'forgot-password': 'Forgot password',
    'reset-password': resetStep === 1 ? 'Verify reset code' : 'Set new password',
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.chat.authCanvas,
        overflowY: 'auto',
      }}
    >
      {/* Minimal top bar */}
      <Box
        component="header"
        sx={{
          width: '100%',
          height: 60,
          px: { xs: 2, sm: 4 },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: `1px solid ${theme.chat.rowBorder}`,
          flexShrink: 0,
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <ChatBubbleOutlineRoundedIcon
            sx={{ fontSize: 20, color: theme.chat.accent }}
          />
          <Typography
            variant="subtitle1"
            sx={{
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: theme.chat.textPrimary,
            }}
          >
            boomchat
          </Typography>
        </Stack>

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
              backgroundColor: theme.chat.panel,
              color: theme.chat.textPrimary,
              '&:hover': {
                backgroundColor: theme.chat.surfaceHover,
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
      </Box>

      {/* Centered auth column */}
      <Box
        component="main"
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          px: 2,
          py: { xs: 4, sm: 6 },
        }}
      >
        <Box sx={{ width: '100%', maxWidth: 400 }}>
          {/* Centered wordmark above form */}
          <Stack spacing={0.75} alignItems="center" sx={{ mb: 3 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Box
                sx={{
                  width: 30,
                  height: 30,
                  borderRadius: '4px',
                  backgroundColor: theme.chat.accentSoft,
                  border: `1px solid ${theme.chat.accentBorder}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ChatBubbleOutlineRoundedIcon
                  sx={{ fontSize: 17, color: theme.chat.accent }}
                />
              </Box>
              <Typography
                variant="h5"
                sx={{
                  color: theme.chat.textPrimary,
                  fontWeight: 700,
                  letterSpacing: '-0.03em',
                }}
              >
                boomchat
              </Typography>
            </Stack>
            <Box
              sx={{
                width: 48,
                height: 2,
                backgroundColor: theme.chat.accent,
              }}
            />
          </Stack>

          {/* Crisp rectangular bordered form card */}
          <Box
            sx={{
              width: '100%',
              p: { xs: 2.75, sm: 3.5 },
              backgroundColor: theme.chat.panel,
              border: `1px solid ${theme.chat.border}`,
              borderRadius: '4px',
            }}
          >
            <Typography
              variant="h6"
              component="h1"
              sx={{
                fontWeight: 700,
                fontSize: '1.35rem',
                color: theme.chat.textPrimary,
                mb: 2,
                letterSpacing: '-0.02em',
              }}
            >
              {headingByView[view]}
            </Typography>

            {notice && (
              <Alert severity="success" variant="outlined" sx={{ mb: 2 }}>
                {notice}
              </Alert>
            )}

            {error && (
              <Alert severity="error" variant="outlined" sx={{ mb: 2 }}>
                {error}
                {unverifiedEmail && (
                  <Box sx={{ mt: 1 }}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={handleVerifyExistingAndResend}
                      disabled={resending}
                      sx={{ borderRadius: '4px', fontSize: '0.78rem' }}
                    >
                      {resending ? 'Sending OTP...' : 'Verify existing account / Resend OTP'}
                    </Button>
                  </Box>
                )}
              </Alert>
            )}

            {/* LOGIN VIEW */}
            {view === 'login' && (
              <Box component="form" onSubmit={handleLoginSubmit} noValidate>
                <Stack spacing={2}>
                  <Box>
                    <FieldLabel htmlFor="login-identifier">
                      Email or Username
                    </FieldLabel>
                    <TextField
                      id="login-identifier"
                      fullWidth
                      required
                      autoFocus
                      autoComplete="username"
                      placeholder="you@example.com or alex"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (error) setError('');
                      }}
                      disabled={submitting}
                      sx={inputSx}
                    />
                  </Box>

                  <Box>
                    <FieldLabel
                      htmlFor="login-password"
                      rightAdornment={
                        <Link
                          component="button"
                          type="button"
                          underline="hover"
                          onClick={() =>
                            goToView('forgot-password', {
                              email: EMAIL_PATTERN.test(identifier.trim())
                                ? identifier.trim()
                                : targetEmail,
                            })
                          }
                          sx={{
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            color: theme.chat.info,
                          }}
                        >
                          Forgot password?
                        </Link>
                      }
                    >
                      Password
                    </FieldLabel>
                    <TextField
                      id="login-password"
                      fullWidth
                      required
                      autoComplete="current-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter your password"
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        if (error) setError('');
                      }}
                      disabled={submitting}
                      sx={inputSx}
                      InputProps={{
                        endAdornment: renderPasswordToggle(
                          showPassword,
                          () => setShowPassword((prev) => !prev),
                          'password'
                        ),
                      }}
                    />
                  </Box>

                  <Button
                    type="submit"
                    fullWidth
                    size="large"
                    variant="contained"
                    disabled={submitting}
                    startIcon={
                      submitting ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : null
                    }
                    sx={primaryButtonSx}
                  >
                    {submitting ? 'Signing in...' : 'Sign in'}
                  </Button>
                </Stack>
              </Box>
            )}

            {/* REGISTER VIEW */}
            {view === 'register' && (
              <Box component="form" onSubmit={handleRegisterSubmit} noValidate>
                <Stack spacing={2}>
                  <Box>
                    <FieldLabel htmlFor="register-email">Email</FieldLabel>
                    <TextField
                      id="register-email"
                      fullWidth
                      required
                      autoFocus
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={regEmail}
                      onChange={(e) => {
                        setRegEmail(e.target.value);
                        if (error) clearFeedback();
                      }}
                      disabled={submitting}
                      sx={inputSx}
                    />
                  </Box>

                  <Box>
                    <FieldLabel htmlFor="register-username">
                      Username
                    </FieldLabel>
                    <TextField
                      id="register-username"
                      fullWidth
                      required
                      autoComplete="username"
                      placeholder="Choose a display name"
                      value={regUsername}
                      onChange={(e) => {
                        setRegUsername(e.target.value);
                        if (error) setError('');
                      }}
                      inputProps={{ maxLength: 30 }}
                      disabled={submitting}
                      sx={inputSx}
                    />
                  </Box>

                  <Box>
                    <FieldLabel htmlFor="register-password">Password</FieldLabel>
                    <TextField
                      id="register-password"
                      fullWidth
                      required
                      autoComplete="new-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Minimum 6 characters"
                      value={regPassword}
                      onChange={(e) => {
                        setRegPassword(e.target.value);
                        if (error) setError('');
                      }}
                      disabled={submitting}
                      sx={inputSx}
                      InputProps={{
                        endAdornment: renderPasswordToggle(
                          showPassword,
                          () => setShowPassword((prev) => !prev),
                          'password'
                        ),
                      }}
                    />
                  </Box>

                  <Button
                    type="submit"
                    fullWidth
                    size="large"
                    variant="contained"
                    disabled={submitting}
                    startIcon={
                      submitting ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : null
                    }
                    sx={primaryButtonSx}
                  >
                    {submitting ? 'Creating account...' : 'Create account'}
                  </Button>
                </Stack>
              </Box>
            )}

            {/* VERIFY EMAIL OTP VIEW */}
            {view === 'verify-otp' && (
              <Box component="form" onSubmit={handleVerifyEmailOtpSubmit} noValidate>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 2, lineHeight: 1.5 }}
                >
                  Enter the 6-digit verification code sent to{' '}
                  <Box
                    component="span"
                    sx={{ fontWeight: 600, color: theme.chat.textPrimary }}
                  >
                    {targetEmail || 'your email'}
                  </Box>
                  .
                </Typography>

                <Stack spacing={2}>
                  {!targetEmail && (
                    <Box>
                      <FieldLabel htmlFor="verify-email-input">Email</FieldLabel>
                      <TextField
                        id="verify-email-input"
                        fullWidth
                        required
                        type="email"
                        placeholder="you@example.com"
                        value={targetEmail}
                        onChange={(e) => setTargetEmail(e.target.value)}
                        disabled={submitting}
                        sx={inputSx}
                      />
                    </Box>
                  )}

                  <Box>
                    <FieldLabel htmlFor="verify-otp-input">6-digit OTP</FieldLabel>
                    <TextField
                      id="verify-otp-input"
                      fullWidth
                      required
                      autoFocus
                      placeholder="000000"
                      value={otp}
                      onChange={(e) => handleOtpChange(e.target.value)}
                      inputProps={{
                        maxLength: 6,
                        inputMode: 'numeric',
                        autoComplete: 'one-time-code',
                      }}
                      disabled={submitting}
                      sx={otpInputSx}
                    />
                  </Box>

                  <Button
                    type="submit"
                    fullWidth
                    size="large"
                    variant="contained"
                    disabled={submitting || otp.length !== 6}
                    startIcon={
                      submitting ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : null
                    }
                    sx={primaryButtonSx}
                  >
                    {submitting ? 'Verifying...' : 'Verify & Continue'}
                  </Button>

                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ pt: 0.5 }}
                  >
                    <Button
                      size="small"
                      variant="text"
                      onClick={handleResendVerificationOtp}
                      disabled={cooldown > 0 || resending || !targetEmail}
                      sx={{
                        px: 0,
                        fontSize: '0.8rem',
                        color:
                          cooldown > 0 ? theme.chat.textSecondary : theme.chat.accent,
                      }}
                    >
                      {resending
                        ? 'Sending...'
                        : cooldown > 0
                        ? `Resend OTP in ${cooldown}s`
                        : 'Resend OTP'}
                    </Button>

                    <Link
                      component="button"
                      type="button"
                      underline="hover"
                      onClick={() => goToView('login')}
                      sx={{
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: theme.chat.textSecondary,
                      }}
                    >
                      Back to login
                    </Link>
                  </Stack>
                </Stack>
              </Box>
            )}

            {/* FORGOT PASSWORD VIEW */}
            {view === 'forgot-password' && (
              <Box component="form" onSubmit={handleForgotPasswordSubmit} noValidate>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 2, lineHeight: 1.5 }}
                >
                  Enter your account email and we will send a 6-digit OTP to
                  reset your password.
                </Typography>

                <Stack spacing={2}>
                  <Box>
                    <FieldLabel htmlFor="forgot-email-input">Email</FieldLabel>
                    <TextField
                      id="forgot-email-input"
                      fullWidth
                      required
                      autoFocus
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={targetEmail}
                      onChange={(e) => {
                        setTargetEmail(e.target.value);
                        if (error) setError('');
                      }}
                      disabled={submitting}
                      sx={inputSx}
                    />
                  </Box>

                  <Button
                    type="submit"
                    fullWidth
                    size="large"
                    variant="contained"
                    disabled={submitting}
                    startIcon={
                      submitting ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : null
                    }
                    sx={primaryButtonSx}
                  >
                    {submitting ? 'Sending OTP...' : 'Send reset OTP'}
                  </Button>

                  <Box sx={{ textAlign: 'center', pt: 0.5 }}>
                    <Link
                      component="button"
                      type="button"
                      underline="hover"
                      onClick={() => goToView('login')}
                      sx={{
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: theme.chat.textSecondary,
                      }}
                    >
                      Back to login
                    </Link>
                  </Box>
                </Stack>
              </Box>
            )}

            {/* RESET PASSWORD VIEW (2-step) */}
            {view === 'reset-password' && resetStep === 1 && (
              <Box component="form" onSubmit={handleVerifyResetOtpSubmit} noValidate>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 2, lineHeight: 1.5 }}
                >
                  Step 1 of 2 — Enter the 6-digit reset code sent to{' '}
                  <Box
                    component="span"
                    sx={{ fontWeight: 600, color: theme.chat.textPrimary }}
                  >
                    {targetEmail}
                  </Box>
                  .
                </Typography>

                <Stack spacing={2}>
                  <Box>
                    <FieldLabel htmlFor="reset-otp-input">6-digit OTP</FieldLabel>
                    <TextField
                      id="reset-otp-input"
                      fullWidth
                      required
                      autoFocus
                      placeholder="000000"
                      value={otp}
                      onChange={(e) => handleOtpChange(e.target.value)}
                      inputProps={{
                        maxLength: 6,
                        inputMode: 'numeric',
                        autoComplete: 'one-time-code',
                      }}
                      disabled={submitting}
                      sx={otpInputSx}
                    />
                  </Box>

                  <Button
                    type="submit"
                    fullWidth
                    size="large"
                    variant="contained"
                    disabled={submitting || otp.length !== 6}
                    startIcon={
                      submitting ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : null
                    }
                    sx={primaryButtonSx}
                  >
                    {submitting ? 'Checking code...' : 'Verify OTP'}
                  </Button>

                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ pt: 0.5 }}
                  >
                    <Button
                      size="small"
                      variant="text"
                      onClick={handleResendResetOtp}
                      disabled={cooldown > 0 || resending}
                      sx={{
                        px: 0,
                        fontSize: '0.8rem',
                        color:
                          cooldown > 0 ? theme.chat.textSecondary : theme.chat.accent,
                      }}
                    >
                      {resending
                        ? 'Sending...'
                        : cooldown > 0
                        ? `Resend OTP in ${cooldown}s`
                        : 'Resend OTP'}
                    </Button>

                    <Link
                      component="button"
                      type="button"
                      underline="hover"
                      onClick={() => goToView('login')}
                      sx={{
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: theme.chat.textSecondary,
                      }}
                    >
                      Back to login
                    </Link>
                  </Stack>
                </Stack>
              </Box>
            )}

            {view === 'reset-password' && resetStep === 2 && (
              <Box component="form" onSubmit={handleResetPasswordSubmit} noValidate>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mb: 2, lineHeight: 1.5 }}
                >
                  Step 2 of 2 — Choose a new password (minimum 6 characters).
                </Typography>

                <Stack spacing={2}>
                  <Box>
                    <FieldLabel htmlFor="reset-new-password">New Password</FieldLabel>
                    <TextField
                      id="reset-new-password"
                      fullWidth
                      required
                      autoFocus
                      autoComplete="new-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Minimum 6 characters"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (error) setError('');
                      }}
                      disabled={submitting}
                      sx={inputSx}
                      InputProps={{
                        endAdornment: renderPasswordToggle(
                          showPassword,
                          () => setShowPassword((prev) => !prev),
                          'new password'
                        ),
                      }}
                    />
                  </Box>

                  <Box>
                    <FieldLabel htmlFor="reset-confirm-password">
                      Confirm Password
                    </FieldLabel>
                    <TextField
                      id="reset-confirm-password"
                      fullWidth
                      required
                      autoComplete="new-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      placeholder="Re-enter new password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (error) setError('');
                      }}
                      disabled={submitting}
                      sx={inputSx}
                      InputProps={{
                        endAdornment: renderPasswordToggle(
                          showConfirmPassword,
                          () => setShowConfirmPassword((prev) => !prev),
                          'confirm password'
                        ),
                      }}
                    />
                  </Box>

                  <Button
                    type="submit"
                    fullWidth
                    size="large"
                    variant="contained"
                    disabled={submitting}
                    startIcon={
                      submitting ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : null
                    }
                    sx={primaryButtonSx}
                  >
                    {submitting ? 'Resetting password...' : 'Reset password'}
                  </Button>

                  <Box sx={{ textAlign: 'center', pt: 0.5 }}>
                    <Link
                      component="button"
                      type="button"
                      underline="hover"
                      onClick={() => goToView('login')}
                      sx={{
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        color: theme.chat.textSecondary,
                      }}
                    >
                      Back to login
                    </Link>
                  </Box>
                </Stack>
              </Box>
            )}
          </Box>

          {/* Clean divider + secondary mode-switch button on login / register */}
          {(view === 'login' || view === 'register') && (
            <>
              <Divider
                sx={{
                  my: 2.5,
                  color: theme.chat.textSecondary,
                  fontSize: '0.78rem',
                  '&::before, &::after': {
                    borderColor: theme.chat.rowBorder,
                  },
                }}
              >
                {view === 'login' ? 'New to boomchat?' : 'Already have an account?'}
              </Divider>

              <Button
                fullWidth
                variant="outlined"
                onClick={() =>
                  goToView(view === 'login' ? 'register' : 'login')
                }
                disabled={submitting}
                sx={{
                  py: 1.05,
                  borderRadius: '4px',
                  borderColor: theme.chat.border,
                  backgroundColor: theme.chat.panel,
                  color: theme.chat.textPrimary,
                  fontWeight: 600,
                  '&:hover': {
                    borderColor: theme.chat.inputBorderHover,
                    backgroundColor: theme.chat.surfaceHover,
                  },
                }}
              >
                {view === 'login'
                  ? 'Create your boomchat account'
                  : 'Sign in to boomchat'}
              </Button>
            </>
          )}
        </Box>
      </Box>
    </Box>
  );
}

export default AuthPage;
