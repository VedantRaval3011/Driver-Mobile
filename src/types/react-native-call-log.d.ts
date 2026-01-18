declare module 'react-native-call-log' {
  export interface RawCallLog {
    dateTime: string;
    duration: string;
    name: string;
    phoneNumber: string;
    rawType: number;
    timestamp: string;
    type: string;
    rawId: number;
  }

  interface CallLogs {
    load(limit: number, filter?: any): Promise<RawCallLog[]>;
    loadAll(): Promise<RawCallLog[]>;
  }

  const callLogs: CallLogs;
  export default callLogs;
}
