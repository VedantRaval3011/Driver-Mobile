/**
 * Call Log Bridge Service
 * 
 * Manages the communication bridge between the PWA and React Native app.
 * Handles deep link processing, HTTP server lifecycle, and call log caching.
 */

import { Linking, AppState, AppStateStatus, NativeEventEmitter, NativeModules } from 'react-native';
import { refreshCallLogs, getCachedCallLogs, getServerStatus, setServerStatus } from './httpServer';
import { CallLogEntry } from './callLogs';

export type BridgeEventType = 
  | 'logs_requested'
  | 'logs_fetched'
  | 'logs_error'
  | 'server_started'
  | 'server_stopped'
  | 'deep_link_received';

export interface BridgeEvent {
  type: BridgeEventType;
  data?: any;
  timestamp: number;
}

type BridgeEventListener = (event: BridgeEvent) => void;

class CallLogBridgeService {
  private listeners: Set<BridgeEventListener> = new Set();
  private isInitialized: boolean = false;
  private deepLinkSubscription: any = null;
  private appStateSubscription: any = null;
  private pendingRequest: boolean = false;

  /**
   * Initialize the bridge service
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    // Set up deep link listener
    this.deepLinkSubscription = Linking.addEventListener('url', this.handleDeepLink);
    
    // Check for initial deep link (app opened via link)
    const initialUrl = await Linking.getInitialURL();
    if (initialUrl) {
      this.processDeepLink(initialUrl);
    }

    // Listen for app state changes
    this.appStateSubscription = AppState.addEventListener('change', this.handleAppStateChange);

    // Mark server as running
    setServerStatus('running');
    this.emit({ type: 'server_started', timestamp: Date.now() });

    this.isInitialized = true;
    console.log('CallLogBridgeService initialized');
  }

  /**
   * Cleanup the bridge service
   */
  cleanup(): void {
    if (this.deepLinkSubscription) {
      this.deepLinkSubscription.remove();
      this.deepLinkSubscription = null;
    }
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }

    setServerStatus('stopped');
    this.emit({ type: 'server_stopped', timestamp: Date.now() });
    
    this.listeners.clear();
    this.isInitialized = false;
  }

  /**
   * Handle deep link events
   */
  private handleDeepLink = (event: { url: string }): void => {
    this.processDeepLink(event.url);
  };

  /**
   * Process a deep link URL
   */
  private processDeepLink(url: string): void {
    console.log('Deep link received:', url);
    this.emit({ type: 'deep_link_received', data: { url }, timestamp: Date.now() });

    // Parse the URL manually (React Native URL API is limited)
    // Expected format: driverapp://calllogs/request?limit=100
    try {
      // Extract scheme, host, and path
      const schemeMatch = url.match(/^([a-z]+):\/\//i);
      const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : '';
      
      const withoutScheme = url.replace(/^[a-z]+:\/\//i, '');
      const [hostAndPath, queryString] = withoutScheme.split('?');
      const [host, ...pathParts] = hostAndPath.split('/');
      const path = '/' + pathParts.join('/');

      // Parse query parameters
      const params: Record<string, string> = {};
      if (queryString) {
        queryString.split('&').forEach(param => {
          const [key, value] = param.split('=');
          if (key) params[key] = decodeURIComponent(value || '');
        });
      }

      if (scheme === 'driverapp' && host === 'calllogs') {
        if (path === '/request' || path === '' || path === '/') {
          const limit = parseInt(params.limit || '100', 10);
          this.handleLogsRequest(limit);
        }
      }
    } catch (error) {
      // Try legacy format: driverapp://calllogs/request
      if (url.includes('driverapp://calllogs')) {
        this.handleLogsRequest(100);
      }
    }
  }

  /**
   * Handle app state changes
   */
  private handleAppStateChange = (nextAppState: AppStateStatus): void => {
    if (nextAppState === 'active') {
      setServerStatus('running');
      // Process any pending requests when app becomes active
      if (this.pendingRequest) {
        this.pendingRequest = false;
        this.handleLogsRequest(100);
      }
    } else if (nextAppState === 'background') {
      // Keep server running in background for a short time
      setServerStatus('running');
    }
  };

  /**
   * Handle a request to fetch call logs (triggered by deep link or direct call)
   */
  async handleLogsRequest(limit: number = 100): Promise<{
    success: boolean;
    logs: CallLogEntry[];
    error?: string;
  }> {
    this.emit({ type: 'logs_requested', data: { limit }, timestamp: Date.now() });

    try {
      const result = await refreshCallLogs(limit);
      
      if (result.success) {
        this.emit({ 
          type: 'logs_fetched', 
          data: { count: result.logs.length }, 
          timestamp: Date.now() 
        });
        return { success: true, logs: result.logs };
      } else {
        this.emit({ 
          type: 'logs_error', 
          data: { error: result.error }, 
          timestamp: Date.now() 
        });
        return { success: false, logs: [], error: result.error };
      }
    } catch (error: any) {
      const errorMessage = error.message || 'Unknown error';
      this.emit({ type: 'logs_error', data: { error: errorMessage }, timestamp: Date.now() });
      return { success: false, logs: [], error: errorMessage };
    }
  }

  /**
   * Get current bridge status
   */
  getStatus(): {
    initialized: boolean;
    serverStatus: ReturnType<typeof getServerStatus>;
    cachedLogs: ReturnType<typeof getCachedCallLogs>;
  } {
    return {
      initialized: this.isInitialized,
      serverStatus: getServerStatus(),
      cachedLogs: getCachedCallLogs(),
    };
  }

  /**
   * Subscribe to bridge events
   */
  subscribe(listener: BridgeEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Emit an event to all listeners
   */
  private emit(event: BridgeEvent): void {
    this.listeners.forEach(listener => {
      try {
        listener(event);
      } catch (error) {
        console.error('Error in bridge event listener:', error);
      }
    });
  }

  /**
   * Generate a URL for PWA to check call logs
   * (For displaying to user or QR code)
   */
  getAvailableEndpoints(): {
    status: string;
    callLogs: string;
    requestLogs: string;
  } {
    const { port } = getServerStatus();
    const baseUrl = `http://localhost:${port}`;
    return {
      status: `${baseUrl}/status`,
      callLogs: `${baseUrl}/call-logs`,
      requestLogs: `${baseUrl}/request-logs`,
    };
  }
}

// Export singleton instance
export const callLogBridge = new CallLogBridgeService();
export default callLogBridge;
