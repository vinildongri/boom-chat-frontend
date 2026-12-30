import React from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';
import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CallProvider } from './context/CallContext';
import { SocketProvider } from './context/SocketContext';
import { ThemeModeProvider, useThemeMode } from './context/ThemeModeContext';
import CallModal from './components/CallModal';
import AuthPage from './pages/AuthPage';
import ChatPage from './pages/ChatPage';

function FullScreenLoader() {
  return (
    <Box
      sx={(theme) => ({
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.chat.canvas,
      })}
    >
      <CircularProgress color="primary" size={32} />
    </Box>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, authLoading } = useAuth();
  if (authLoading) return <FullScreenLoader />;
  return isAuthenticated ? children : <Navigate to="/auth" replace />;
}

function PublicOnlyRoute({ children }) {
  const { isAuthenticated, authLoading } = useAuth();
  if (authLoading) return <FullScreenLoader />;
  return isAuthenticated ? <Navigate to="/chat" replace /> : children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/auth"
        element={
          <PublicOnlyRoute>
            <AuthPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/chat"
        element={
          <ProtectedRoute>
            <ChatPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/chat" replace />} />
    </Routes>
  );
}

function ThemedAppShell() {
  const { theme } = useThemeMode();

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <SocketProvider>
          <CallProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
            <CallModal />
          </CallProvider>
        </SocketProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

function App() {
  return (
    <ThemeModeProvider>
      <ThemedAppShell />
    </ThemeModeProvider>
  );
}

export default App;
