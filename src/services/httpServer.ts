/**
 * Simple HTTP Server for PWA-to-RN communication
 * 
 * This module provides a lightweight HTTP server that runs on the device,
 * allowing the PWA to communicate with the React Native app.
 * 
 * Note: This uses a polling-based approach since React Native doesn't have
 * built-in HTTP server capabilities. We'll use a TcpSocket-based implementation.
 */

import { CallLogEntry, readCallLogsWithPermission } from './callLogs';

// Storage for the latest call logs to serve to PWA
let cachedCallLogs: CallLogEntry[] = [];
let lastFetchTime: number = 0;
let serverStatus: 'stopped' | 'running' | 'error' = 'stopped';
let serverError: string | null = null;

// Port for the HTTP server
export const HTTP_SERVER_PORT = 8765;

/**
 * Update the cached call logs
 */
export async function refreshCallLogs(limit: number = 100): Promise<{
  success: boolean;
  logs: CallLogEntry[];
  error?: string;
}> {
  const result = await readCallLogsWithPermission(limit);
  
  if (result.success) {
    cachedCallLogs = result.logs;
    lastFetchTime = Date.now();
  }
  
  return result;
}

/**
 * Get the cached call logs
 */
export function getCachedCallLogs(): {
  logs: CallLogEntry[];
  lastFetchTime: number;
  count: number;
} {
  return {
    logs: cachedCallLogs,
    lastFetchTime,
    count: cachedCallLogs.length,
  };
}

/**
 * Get server status
 */
export function getServerStatus(): {
  status: typeof serverStatus;
  port: number;
  error: string | null;
  logsCount: number;
  lastFetchTime: number;
} {
  return {
    status: serverStatus,
    port: HTTP_SERVER_PORT,
    error: serverError,
    logsCount: cachedCallLogs.length,
    lastFetchTime,
  };
}

/**
 * Clear cached logs
 */
export function clearCachedLogs(): void {
  cachedCallLogs = [];
  lastFetchTime = 0;
}

/**
 * Set server status (called from the native module or background service)
 */
export function setServerStatus(status: typeof serverStatus, error?: string): void {
  serverStatus = status;
  serverError = error || null;
}

/**
 * Format call logs response for API
 */
export function formatCallLogsResponse(): {
  success: boolean;
  data: {
    callLogs: CallLogEntry[];
    count: number;
    fetchedAt: string;
    deviceTime: string;
  };
} {
  return {
    success: true,
    data: {
      callLogs: cachedCallLogs,
      count: cachedCallLogs.length,
      fetchedAt: lastFetchTime ? new Date(lastFetchTime).toISOString() : '',
      deviceTime: new Date().toISOString(),
    },
  };
}

/**
 * Simple request handler responses
 * These are used to construct HTTP responses
 */
export const HttpResponses = {
  corsHeaders: {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Content-Type': 'application/json',
  },

  status: () => JSON.stringify({
    success: true,
    status: 'running',
    appName: 'DriverApp',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    logsAvailable: cachedCallLogs.length,
  }),

  callLogs: () => JSON.stringify(formatCallLogsResponse()),

  requestLogsResponse: (success: boolean, message: string, logsCount?: number) => 
    JSON.stringify({
      success,
      message,
      logsCount: logsCount ?? cachedCallLogs.length,
      timestamp: new Date().toISOString(),
    }),

  error: (message: string, code: number = 500) => JSON.stringify({
    success: false,
    error: message,
    code,
    timestamp: new Date().toISOString(),
  }),

  notFound: () => JSON.stringify({
    success: false,
    error: 'Endpoint not found',
    code: 404,
    availableEndpoints: ['/status', '/call-logs', '/request-logs'],
  }),
};
