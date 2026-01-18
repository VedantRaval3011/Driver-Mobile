import { PermissionsAndroid, Platform } from 'react-native';
import CallLogs from 'react-native-call-log';

export interface CallLogEntry {
  id: string;
  phoneNumber: string;
  callType: 'incoming' | 'outgoing' | 'missed' | 'rejected' | 'blocked' | 'unknown';
  duration: number;
  timestamp: string;
  contactName?: string;
  rawId?: string;
}

/**
 * Check if the app has READ_CALL_LOG permission
 */
export async function hasCallLogPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }
  
  try {
    const result = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.READ_CALL_LOG
    );
    return result;
  } catch (error) {
    console.error('Error checking call log permission:', error);
    return false;
  }
}

/**
 * Request READ_CALL_LOG permission from the user
 */
export async function requestCallLogPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }

  try {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
      {
        title: 'Call Log Permission',
        message: 'This app needs access to your call logs to sync them with your company dashboard.',
        buttonNeutral: 'Ask Me Later',
        buttonNegative: 'Cancel',
        buttonPositive: 'OK',
      }
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch (error) {
    console.error('Error requesting call log permission:', error);
    return false;
  }
}

/**
 * Map Android call type to our CallLogEntry type
 */
function mapCallType(type: string | number): CallLogEntry['callType'] {
  // Convert to string for consistent lookup
  const typeStr = String(type).toUpperCase();
  
  const typeMap: Record<string, CallLogEntry['callType']> = {
    'INCOMING': 'incoming',
    'OUTGOING': 'outgoing',
    'MISSED': 'missed',
    'REJECTED': 'rejected',
    'BLOCKED': 'blocked',
    '1': 'incoming',
    '2': 'outgoing',
    '3': 'missed',
    '5': 'rejected',
    '6': 'blocked',
  };
  return typeMap[typeStr] || 'unknown';
}

/**
 * Read call logs from the device
 * @param limit Maximum number of logs to fetch (default: 100)
 */
export async function readCallLogs(limit: number = 100): Promise<CallLogEntry[]> {
  if (Platform.OS !== 'android') {
    throw new Error('Call log access is only available on Android');
  }

  const hasPermission = await hasCallLogPermission();
  if (!hasPermission) {
    throw new Error('Call log permission not granted');
  }

  try {
    const logs = await CallLogs.load(limit);
    
    return logs.map((log: any, index: number) => ({
      id: log.rawId?.toString() || `${log.phoneNumber}-${log.dateTime}-${index}`,
      phoneNumber: log.phoneNumber || log.number || 'Unknown',
      callType: mapCallType(log.type || log.rawType),
      duration: parseInt(log.duration, 10) || 0,
      timestamp: log.dateTime || new Date().toISOString(),
      contactName: log.name || undefined,
      rawId: log.rawId?.toString(),
    }));
  } catch (error: any) {
    console.error('Error reading call logs:', error);
    throw new Error(error.message || 'Failed to read call logs');
  }
}

/**
 * Read call logs with automatic permission request if needed
 * @param limit Maximum number of logs to fetch
 */
export async function readCallLogsWithPermission(limit: number = 100): Promise<{
  success: boolean;
  logs: CallLogEntry[];
  permissionDenied?: boolean;
  error?: string;
}> {
  if (Platform.OS !== 'android') {
    return {
      success: false,
      logs: [],
      error: 'Call log access is only available on Android',
    };
  }

  let hasPermission = await hasCallLogPermission();
  
  if (!hasPermission) {
    hasPermission = await requestCallLogPermission();
    if (!hasPermission) {
      return {
        success: false,
        logs: [],
        permissionDenied: true,
        error: 'Call log permission denied by user',
      };
    }
  }

  try {
    const logs = await readCallLogs(limit);
    return {
      success: true,
      logs,
    };
  } catch (error: any) {
    return {
      success: false,
      logs: [],
      error: error.message || 'Failed to read call logs',
    };
  }
}
