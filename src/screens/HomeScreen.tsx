import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { readCallLogs, requestCallLogPermission, hasCallLogPermission, CallLogEntry } from '../services/callLogs';
import { callLogBridge, BridgeEvent } from '../services/CallLogBridgeService';
import { getCachedCallLogs } from '../services/httpServer';

export default function HomeScreen() {
  const { signOut, userData } = useAuth();
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncCount, setLastSyncCount] = useState(0);
  const [hasPermission, setHasPermission] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<'initializing' | 'running' | 'error'>('initializing');

  useEffect(() => {
    initializeBridgeAndLoad();
    
    // Subscribe to bridge events
    const unsubscribe = callLogBridge.subscribe(handleBridgeEvent);
    
    return () => {
      unsubscribe();
      callLogBridge.cleanup();
    };
  }, []);

  const handleBridgeEvent = (event: BridgeEvent) => {
    console.log('Bridge event:', event.type, event.data);
    
    switch (event.type) {
      case 'logs_requested':
        // PWA requested logs via deep link
        Alert.alert('PWA Request', 'Call logs requested from PWA');
        break;
      case 'logs_fetched':
        // Refresh our display with the fetched logs
        const { logs } = getCachedCallLogs();
        setCallLogs(logs);
        break;
      case 'logs_error':
        Alert.alert('Error', event.data?.error || 'Failed to fetch logs');
        break;
      case 'server_started':
        setBridgeStatus('running');
        break;
      case 'server_stopped':
        setBridgeStatus('error');
        break;
    }
  };

  const initializeBridgeAndLoad = async () => {
    try {
      await callLogBridge.initialize();
      setBridgeStatus('running');
      await checkPermissionAndLoad();
    } catch (error) {
      console.error('Bridge initialization error:', error);
      setBridgeStatus('error');
    }
  };

  const checkPermissionAndLoad = async () => {
    if (Platform.OS !== 'android') {
      Alert.alert('Not Supported', 'Call log access is only available on Android devices.');
      return;
    }
    const permission = await hasCallLogPermission();
    setHasPermission(permission);
    if (permission) loadCallLogs();
  };

  const loadCallLogs = async () => {
    setIsLoading(true);
    try {
      const logs = await readCallLogs(100);
      setCallLogs(logs);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to load call logs');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestPermission = async () => {
    const granted = await requestCallLogPermission();
    setHasPermission(granted);
    if (granted) loadCallLogs();
    else Alert.alert('Permission Denied', 'Please enable call log access in your device settings.');
  };

  const handleSyncCallLogs = async () => {
    if (callLogs.length === 0) { Alert.alert('No Logs', 'No call logs to sync'); return; }
    setIsSyncing(true);
    try {
      const response = await api.syncCallLogs(callLogs);
      setLastSyncCount(response.inserted || 0);
      Alert.alert('Sync Complete', `Successfully synced ${response.inserted || 0} new call logs`);
    } catch (error: any) {
      Alert.alert('Sync Failed', error.message || 'Failed to sync call logs');
    } finally {
      setIsSyncing(false);
    }
  };

  const onRefresh = useCallback(async () => { setRefreshing(true); await loadCallLogs(); setRefreshing(false); }, []);

  const formatDuration = (seconds: number) => seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const formatDate = (timestamp: string) => new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const getCallTypeColor = (type: string) => ({ incoming: '#10b981', outgoing: '#3b82f6', missed: '#ef4444' }[type] || '#71717a');
  const getCallTypeIcon = (type: string) => ({ incoming: '📞', outgoing: '📱', missed: '📵' }[type] || '📞');

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Welcome back,</Text>
          <Text style={styles.userName}>{userData?.name || 'Driver'}</Text>
        </View>
        <TouchableOpacity style={styles.logoutButton} onPress={signOut}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.statsRow}>
        <View style={[styles.statCard, { backgroundColor: '#10b981' }]}>
          <Text style={styles.statEmoji}>📞</Text>
          <Text style={styles.statValue}>{callLogs.filter(l => l.callType === 'incoming').length}</Text>
          <Text style={styles.statLabel}>Incoming</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: '#3b82f6' }]}>
          <Text style={styles.statEmoji}>📱</Text>
          <Text style={styles.statValue}>{callLogs.filter(l => l.callType === 'outgoing').length}</Text>
          <Text style={styles.statLabel}>Outgoing</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: '#ef4444' }]}>
          <Text style={styles.statEmoji}>📵</Text>
          <Text style={styles.statValue}>{callLogs.filter(l => l.callType === 'missed').length}</Text>
          <Text style={styles.statLabel}>Missed</Text>
        </View>
      </View>

      <TouchableOpacity style={[styles.syncButton, isSyncing && styles.syncButtonDisabled]} onPress={handleSyncCallLogs} disabled={isSyncing || !hasPermission}>
        {isSyncing ? <ActivityIndicator color="#fff" /> : <><Text style={styles.syncIcon}>☁️</Text><Text style={styles.syncText}>Sync Call Logs to Server</Text></>}
      </TouchableOpacity>
      {lastSyncCount > 0 && <Text style={styles.lastSync}>Last sync: {lastSyncCount} logs uploaded</Text>}

      {!hasPermission && Platform.OS === 'android' && (
        <View style={styles.permissionCard}>
          <Text style={styles.permissionTitle}>📱 Permission Required</Text>
          <Text style={styles.permissionText}>Allow access to your call logs to sync them with your company.</Text>
          <TouchableOpacity style={styles.permissionButton} onPress={handleRequestPermission}>
            <Text style={styles.permissionButtonText}>Grant Permission</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.listHeader}>
        <Text style={styles.listTitle}>Recent Call Logs</Text>
        <Text style={styles.listCount}>{callLogs.length} logs</Text>
      </View>

      <ScrollView style={styles.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        {isLoading ? (
          <View style={styles.loadingContainer}><ActivityIndicator size="large" color="#6366f1" /><Text style={styles.loadingText}>Loading call logs...</Text></View>
        ) : callLogs.length === 0 ? (
          <View style={styles.emptyContainer}><Text style={styles.emptyIcon}>📞</Text><Text style={styles.emptyText}>No call logs found</Text></View>
        ) : (
          callLogs.map((log, index) => (
            <View key={log.id || index} style={styles.logItem}>
              <View style={[styles.logIcon, { backgroundColor: getCallTypeColor(log.callType) + '20' }]}>
                <Text style={styles.logIconText}>{getCallTypeIcon(log.callType)}</Text>
              </View>
              <View style={styles.logInfo}>
                <Text style={styles.logNumber}>{log.phoneNumber}</Text>
                <View style={styles.logMeta}>
                  <Text style={[styles.logType, { color: getCallTypeColor(log.callType) }]}>{log.callType.toUpperCase()}</Text>
                  <Text style={styles.logDate}>{formatDate(log.timestamp)}</Text>
                </View>
              </View>
              <View style={styles.logDuration}><Text style={styles.durationText}>{formatDuration(log.duration)}</Text></View>
            </View>
          ))
        )}
        <View style={{ height: 100 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 60, paddingBottom: 20, backgroundColor: '#fff', borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  greeting: { fontSize: 14, color: '#71717a', fontWeight: '600' },
  userName: { fontSize: 24, fontWeight: '900', color: '#18181b' },
  logoutButton: { backgroundColor: '#fef2f2', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  logoutText: { color: '#ef4444', fontWeight: '700', fontSize: 12 },
  statsRow: { flexDirection: 'row', paddingHorizontal: 20, paddingTop: 20, gap: 12 },
  statCard: { flex: 1, borderRadius: 20, padding: 16, alignItems: 'center' },
  statEmoji: { fontSize: 24, marginBottom: 8 },
  statValue: { fontSize: 28, fontWeight: '900', color: '#fff' },
  statLabel: { fontSize: 10, fontWeight: '700', color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase' },
  syncButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#6366f1', marginHorizontal: 20, marginTop: 20, paddingVertical: 16, borderRadius: 16, gap: 8 },
  syncButtonDisabled: { opacity: 0.7 },
  syncIcon: { fontSize: 20 },
  syncText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  lastSync: { textAlign: 'center', marginTop: 8, fontSize: 12, color: '#10b981', fontWeight: '600' },
  permissionCard: { backgroundColor: '#fef3c7', marginHorizontal: 20, marginTop: 20, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: '#fcd34d' },
  permissionTitle: { fontSize: 16, fontWeight: '800', color: '#92400e', marginBottom: 8 },
  permissionText: { fontSize: 14, color: '#a16207', marginBottom: 16 },
  permissionButton: { backgroundColor: '#f59e0b', paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  permissionButtonText: { color: '#fff', fontWeight: '700' },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 24, paddingBottom: 12 },
  listTitle: { fontSize: 18, fontWeight: '800', color: '#18181b' },
  listCount: { fontSize: 12, fontWeight: '600', color: '#71717a' },
  list: { flex: 1, paddingHorizontal: 20 },
  loadingContainer: { alignItems: 'center', paddingVertical: 40 },
  loadingText: { marginTop: 12, fontSize: 14, color: '#71717a' },
  emptyContainer: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { fontSize: 48, marginBottom: 16, opacity: 0.3 },
  emptyText: { fontSize: 16, fontWeight: '700', color: '#71717a' },
  logItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', padding: 16, borderRadius: 16, marginBottom: 12 },
  logIcon: { width: 48, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  logIconText: { fontSize: 20 },
  logInfo: { flex: 1 },
  logNumber: { fontSize: 16, fontWeight: '800', color: '#18181b', marginBottom: 4 },
  logMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logType: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  logDate: { fontSize: 12, color: '#71717a' },
  logDuration: { alignItems: 'flex-end' },
  durationText: { fontSize: 14, fontWeight: '700', color: '#18181b' },
});
